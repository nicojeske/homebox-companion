"""Items inside a container item, against a real Homebox (#213 M14).

``Move`` takes an item as the destination, and its guard against cycles reads Homebox's path
endpoint, so the path must name the items on the way up, not only the locations.

Run with: uv run pytest -m live tests/test_container_items_live.py
"""

from __future__ import annotations

from datetime import date

import pytest
from fastapi import HTTPException

from homebox_companion import HomeboxClient, ItemCreate
from server.services.item_state import Gone, Move, Undo, change_item_state

pytestmark = pytest.mark.live

TODAY = date(2026, 12, 29)


@pytest.mark.asyncio
async def test_move_into_an_item_and_its_guards(
    homebox_api_url: str, homebox_credentials: tuple[str, str], cleanup_items: list[str]
) -> None:
    async with HomeboxClient(base_url=homebox_api_url) as client:
        token = (await client.login(*homebox_credentials))["token"]
        location_id = (await client.list_locations(token))[0]["id"]

        async def make(name: str) -> str:
            item_id = (await client.create_item(token, ItemCreate(name=name, parentId=location_id)))["id"]
            cleanup_items.append(item_id)
            return item_id

        async def parent_of(item_id: str) -> str | None:
            return ((await client.get_item(token, item_id)).get("parent") or {}).get("id")

        async def move(item_id: str, to: str):
            return await change_item_state(client, token, item_id, Move(to), today=TODAY)

        box, tray, screw, old = [await make(n) for n in ("Toolbox", "Tray", "Screw", "Broken crate")]

        moved = await move(tray, box)
        await move(screw, tray)
        assert (await parent_of(tray), await parent_of(screw)) == (box, tray)

        path = [segment["id"] for segment in await client.get_item_path(token, screw)]
        assert path == [location_id, box, tray, screw], "the path names container items too"

        # Itself, a direct child and one two levels down: refused, nothing written.
        for target in (box, tray, screw):
            with pytest.raises(HTTPException) as refused:
                await move(box, target)
            assert refused.value.status_code == 422
        assert await parent_of(box) == location_id

        await change_item_state(client, token, old, Gone("Thrown away"), today=TODAY)
        with pytest.raises(HTTPException) as refused:
            await move(screw, old)
        assert refused.value.status_code == 422

        await change_item_state(client, token, tray, Undo(moved.undo), today=TODAY)
        assert await parent_of(tray) == location_id

        # What a delete does to the things inside a container item.
        await client.delete_item(token, tray)
        assert await parent_of(screw) is None, "deleting a container leaves its contents without a place"
