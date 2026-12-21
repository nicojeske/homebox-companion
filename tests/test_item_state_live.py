"""The item state service against a real Homebox (spec #40): Lend, Returned and Undo keep the rest.

Every other custom field (``Barcode``, a number and a boolean field included) keeps its id,
type and value, and ``archived`` with the sold fields survives each change.

Run with: uv run pytest -m live tests/test_item_state_live.py
"""

from __future__ import annotations

from datetime import date
from typing import Any

import pytest
from fastapi import HTTPException

from homebox_companion import HomeboxClient, ItemCreate
from server.services.entity_writes import entity_update_payload
from server.services.item_state import Lend, Returned, Undo, change_item_state

pytestmark = pytest.mark.live

TODAY = date(2026, 12, 19)
SOLD = {"archived": True, "soldDate": "2025-03-01", "soldTo": "Max", "soldPrice": 40.5, "soldNotes": "eBay"}
LENT = ("Lent to", "Lent since", "Due back")


def _texts(item: dict[str, Any]) -> dict[str, str]:
    return {f["name"]: f["textValue"] for f in item["fields"] if f["name"] in LENT}


@pytest.mark.asyncio
async def test_lend_returned_and_undo_keep_other_fields_and_sold(
    homebox_api_url: str, homebox_credentials: tuple[str, str], cleanup_items: list[str]
) -> None:
    async with HomeboxClient(base_url=homebox_api_url) as client:
        token = (await client.login(*homebox_credentials))["token"]
        location_id = (await client.list_locations(token))[0]["id"]
        made = await client.create_item(token, ItemCreate(name="State drill", parentId=location_id))
        item_id = made["id"]
        cleanup_items.append(item_id)

        payload = entity_update_payload(await client.get_item(token, item_id))
        payload.update(
            SOLD,
            notes="Bought at the hardware store",
            fields=[
                {"type": "text", "name": "Barcode", "textValue": "4006381333931"},
                {"type": "number", "name": "Warranty years", "numberValue": 3},
                {"type": "boolean", "name": "Fragile", "booleanValue": True},
                {"type": "text", "name": "Colour", "textValue": "green"},
            ],
        )
        await client.update_item(token, item_id, payload)
        others = {f["id"]: f for f in (await client.get_item(token, item_id))["fields"]}
        assert len(others) == 4

        async def change(what: Any) -> tuple[Any, dict[str, Any]]:
            result = await change_item_state(client, token, item_id, what, today=TODAY)
            readback = await client.get_item(token, item_id)
            kept = {f["id"]: f for f in readback["fields"] if f["id"] in others}
            assert kept == others, "every other custom field keeps its id, type and value"
            assert {key: readback[key] for key in SOLD} == SOLD
            assert readback["notes"] == "Bought at the hardware store"
            return result, readback

        lent, item = await change(Lend("Jonas", due_back=date(2026, 12, 1)))
        assert _texts(item) == {"Lent to": "Jonas", "Lent since": "2026-12-19", "Due back": "2026-12-01"}
        assert lent.state.loan is not None and lent.state.loan.daysOverdue == 18

        _, item = await change(Lend("JONAS "))
        assert _texts(item) == {"Lent to": "JONAS", "Lent since": "2026-12-19"}, "same borrower keeps Lent since"

        returned, item = await change(Returned())
        assert _texts(item) == {}
        assert returned.state.status == "home"

        _, item = await change(Undo(returned.undo))
        assert _texts(item) == {"Lent to": "JONAS", "Lent since": "2026-12-19"}

        with pytest.raises(HTTPException, match="changed since"):
            # The first Lend's snapshot no longer matches: the loan was replaced since.
            await change_item_state(client, token, item_id, Undo(lent.undo), today=TODAY)
