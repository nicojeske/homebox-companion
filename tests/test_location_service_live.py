"""The location service against a real Homebox (spec #43, ticket #120).

The rename keeps a location's asset ID, notes and custom field; a parent-only change moves it; the
delete guard refuses what Homebox would orphan; a delete that moves gone items keeps them gone.

Run with: uv run pytest -m live tests/test_location_service_live.py
"""

from __future__ import annotations

from datetime import date
from typing import Any

import pytest
from fastapi import HTTPException

from homebox_companion import HomeboxClient, ItemCreate
from server.services.entity_writes import put_entity
from server.services.item_state import Gone, change_item_state
from server.services.locations import create_location, delete_location, update_location

pytestmark = pytest.mark.live

TODAY = date(2026, 12, 21)


def _parent_id(entity: dict[str, Any]) -> str | None:
    return (entity.get("parent") or {}).get("id")


@pytest.mark.asyncio
async def test_rename_and_move_keep_everything_else(
    homebox_api_url: str, homebox_credentials: tuple[str, str], cleanup_locations: list[str]
) -> None:
    async with HomeboxClient(base_url=homebox_api_url) as client:
        token = (await client.login(*homebox_credentials))["token"]
        room = await create_location(client, token, name="Svc room")
        shelf = await create_location(client, token, name="Svc shelf", description="Tools", parent_id=room["id"])
        other = await create_location(client, token, name="Svc other")
        cleanup_locations.extend([shelf["id"], room["id"], other["id"]])
        await put_entity(
            client,
            token,
            await client.get_item(token, shelf["id"]),
            assetId="000-778",
            notes="North wall",
            fields=[{"type": "text", "name": "Zone", "textValue": "north"}],
        )
        before = await client.get_item(token, shelf["id"])

        await update_location(client, token, shelf["id"], {"name": "Svc shelf renamed"})
        renamed = await client.get_item(token, shelf["id"])
        await update_location(client, token, shelf["id"], {"parentId": other["id"]})
        moved = await client.get_item(token, shelf["id"])
        await update_location(client, token, shelf["id"], {"parentId": None})
        top = await client.get_item(token, shelf["id"])

        for entity in (renamed, moved, top):
            assert (entity["assetId"], entity["notes"], entity["description"]) == ("000-778", "North wall", "Tools")
            assert entity["fields"] == before["fields"]
        assert renamed["name"] == "Svc shelf renamed"
        assert _parent_id(renamed) == room["id"]
        assert moved["name"] == "Svc shelf renamed"
        assert _parent_id(moved) == other["id"]
        assert _parent_id(top) is None

        with pytest.raises(HTTPException) as refused:
            await update_location(client, token, shelf["id"], {"parentId": shelf["id"]})
        assert refused.value.status_code == 409


@pytest.mark.asyncio
async def test_delete_guard_refuses_what_homebox_would_orphan_and_move_gone_keeps_items_gone(
    homebox_api_url: str, homebox_credentials: tuple[str, str], cleanup_items: list[str], cleanup_locations: list[str]
) -> None:
    async with HomeboxClient(base_url=homebox_api_url) as client:
        token = (await client.login(*homebox_credentials))["token"]
        room = await create_location(client, token, name="Guard room")
        child = await create_location(client, token, name="Guard shelf", parent_id=room["id"])
        target = await create_location(client, token, name="Guard target")
        cleanup_locations.extend([child["id"], room["id"], target["id"]])
        item = await client.create_item(token, ItemCreate(name="Guard old", parentId=room["id"]))
        cleanup_items.append(item["id"])
        await change_item_state(client, token, item["id"], Gone("Lost"), today=TODAY)

        with pytest.raises(HTTPException) as refused:
            await delete_location(client, token, room["id"], today=TODAY)
        assert refused.value.status_code == 409
        assert "1 item and 1 sub-location" in refused.value.detail
        assert _parent_id(await client.get_item(token, child["id"])) == room["id"]

        with pytest.raises(HTTPException):  # a sub-location is not a gone item
            await delete_location(client, token, room["id"], move_gone_to=target["id"], today=TODAY)
        assert _parent_id(await client.get_item(token, item["id"])) == room["id"]

        await delete_location(client, token, child["id"], today=TODAY)
        await delete_location(client, token, room["id"], move_gone_to=target["id"], today=TODAY)

        moved = await client.get_item(token, item["id"])
        assert _parent_id(moved) == target["id"]
        assert moved["archived"] is True
        assert [f["textValue"] for f in moved["fields"] if f["name"] == "Gone reason"] == ["Lost"]
        remaining = {loc["id"] for loc in await client.list_locations(token)}
        assert room["id"] not in remaining
