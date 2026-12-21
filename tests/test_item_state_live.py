"""The item state service against a real Homebox (spec #40): every change keeps the rest.

Lend, Returned and Undo: every other custom field (``Barcode``, a number and a boolean field
included) keeps its id, type and value, and ``archived`` with the sold fields survives each change.
Gone / Not gone after all / Lend on a gone item: Homebox reads back the sold fields (what its UI
shows as sold), the Given away Notes line comes and goes (and stays when edited), an item archived
in Homebox without a reason comes back, and no other custom field, id or item field changes.

Run with: uv run pytest -m live tests/test_item_state_live.py
"""

from __future__ import annotations

from datetime import date
from typing import Any

import pytest
from fastapi import HTTPException

from homebox_companion import HomeboxClient, ItemCreate
from homebox_companion.homebox.payloads import entity_update_payload
from server.services.item_state import Gone, Lend, NotGone, Returned, Undo, change_item_state, read_item_state

pytestmark = pytest.mark.live

TODAY = date(2026, 12, 19)
SOLD = {"archived": False, "soldDate": "2025-03-01", "soldTo": "Max", "soldPrice": 40.5, "soldNotes": "eBay"}
"""Sold fields on an item that is not archived (not gone): Lend, Returned and Undo leave them."""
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

        lent, item = await change(Lend("Jonas", lent_since=date(2026, 11, 12), due_back=date(2026, 12, 1)))
        assert _texts(item) == {"Lent to": "Jonas", "Lent since": "2026-11-12", "Due back": "2026-12-01"}
        assert lent.state.loan is not None and lent.state.loan.daysOverdue == 18

        _, item = await change(Lend("JONAS "))
        assert _texts(item) == {"Lent to": "JONAS", "Lent since": "2026-11-12"}, "same borrower keeps Lent since"

        returned, item = await change(Returned())
        assert _texts(item) == {}
        assert returned.state.status == "home"

        _, item = await change(Undo(returned.undo))
        assert _texts(item) == {"Lent to": "JONAS", "Lent since": "2026-11-12"}

        with pytest.raises(HTTPException, match="changed since"):
            # The first Lend's snapshot no longer matches: the loan was replaced since.
            await change_item_state(client, token, item_id, Undo(lent.undo), today=TODAY)


UNTOUCHED = ("name", "description", "quantity", "assetId", "manufacturer", "modelNumber", "serialNumber", "insured")
GONE = ("Gone reason", "Gone date")


@pytest.mark.asyncio
async def test_gone_not_gone_and_lend_on_gone_keep_the_rest(
    homebox_api_url: str, homebox_credentials: tuple[str, str], cleanup_items: list[str]
) -> None:
    async with HomeboxClient(base_url=homebox_api_url) as client:
        token = (await client.login(*homebox_credentials))["token"]
        location_id = (await client.list_locations(token))[0]["id"]
        made = await client.create_item(token, ItemCreate(name="Gone kettle", parentId=location_id))
        item_id = made["id"]
        cleanup_items.append(item_id)

        payload = entity_update_payload(await client.get_item(token, item_id))
        payload.update(
            assetId="000-042",
            manufacturer="Acme",
            serialNumber="SN-7",
            notes="Bought at the hardware store",
            fields=[
                {"type": "text", "name": "Barcode", "textValue": "4006381333931"},
                {"type": "number", "name": "Warranty years", "numberValue": 3},
                {"type": "boolean", "name": "Fragile", "booleanValue": True},
                {"type": "text", "name": "Colour", "textValue": "green"},
            ],
        )
        await client.update_item(token, item_id, payload)
        start = await client.get_item(token, item_id)
        others = {f["id"]: f for f in start["fields"]}
        assert len(others) == 4

        async def change(what: Any) -> tuple[Any, dict[str, Any]]:
            result = await change_item_state(client, token, item_id, what, today=TODAY)
            readback = await client.get_item(token, item_id)
            kept = {f["id"]: f for f in readback["fields"] if f["id"] in others}
            assert kept == others, "every other custom field keeps its id, type and value"
            assert {k: readback[k] for k in UNTOUCHED} == {k: start[k] for k in UNTOUCHED}
            assert readback["parent"]["id"] == location_id, "a gone item keeps its location"
            return result, readback

        def state_fields(item: dict[str, Any]) -> dict[str, str]:
            return {f["name"]: f["textValue"] for f in item["fields"] if f["name"] in (*LENT, *GONE)}

        def sold(item: dict[str, Any]) -> tuple[Any, ...]:
            return (item["archived"], item["soldDate"], item["soldTo"], item["soldPrice"], item["soldNotes"])

        # Sold on a lent item: the loan ends, Homebox reads it back as sold.
        await change(Lend("Jonas"))
        gone, item = await change(Gone("Sold", gone_date=date(2026, 12, 18), buyer="Max", price=40.5, note="eBay"))
        assert state_fields(item) == {"Gone reason": "Sold", "Gone date": "2026-12-18"}
        assert sold(item) == (True, "2026-12-18", "Max", 40.5, "eBay")
        assert item["notes"] == "Bought at the hardware store"
        assert gone.state.status == "gone"

        _, item = await change(NotGone())
        assert state_fields(item) == {}
        assert sold(item) == (False, "", "", 0, "")

        # Undo of Not gone puts it back as sold; Undo of Gone brings back the loan.
        _, item = await change(Gone("Sold", buyer="Max", price=40.5))
        back, item = await change(NotGone())
        _, item = await change(Undo(back.undo))
        assert sold(item)[:4] == (True, "2026-12-19", "Max", 40.5)
        await change(NotGone())

        # Given away: one Notes line, taken out again; left alone once edited.
        _, item = await change(Gone("Given away", recipient="Lisa", note="box of cables"))
        assert item["notes"] == "Bought at the hardware store\nGone: given away to Lisa · box of cables"
        assert sold(item) == (True, "", "", 0, ""), "only Sold fills the sold fields"
        _, item = await change(NotGone())
        assert item["notes"] == "Bought at the hardware store"

        await change(Gone("Given away", recipient="Lisa"))
        edited = "Bought at the hardware store\nLisa has it for now"
        payload = entity_update_payload(await client.get_item(token, item_id))
        await client.update_item(token, item_id, {**payload, "notes": edited})
        _, item = await change(NotGone())
        assert item["notes"] == edited
        assert item["archived"] is False

        # Archived in Homebox's UI (no reason): gone, reason not recorded; Not gone brings it back.
        payload = entity_update_payload(await client.get_item(token, item_id))
        await client.update_item(token, item_id, {**payload, "archived": True})
        archived = await client.get_item(token, item_id)
        state = read_item_state(archived, TODAY)
        assert state.status == "gone" and state.gone is not None and state.gone.reason is None
        _, item = await change(NotGone())
        assert item["archived"] is False
        assert item["notes"] == edited

        # Lend on a gone item: back and lent; its Undo makes it gone again.
        await change(Gone("Thrown away", note="handle broke"))
        lent, item = await change(Lend("Ben"))
        assert lent.message == "Back and lent to Ben"
        assert item["archived"] is False
        assert state_fields(item) == {"Lent to": "Ben", "Lent since": "2026-12-19"}
        assert item["notes"] == edited
        _, item = await change(Undo(lent.undo))
        assert item["archived"] is True
        assert state_fields(item) == {"Gone reason": "Thrown away", "Gone date": "2026-12-19"}
        assert item["notes"] == f"{edited}\nGone: thrown away · handle broke"
