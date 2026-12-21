"""Live check of the scan router's lookups against Homebox 0.26.1 (spec #39, ticket #73).

Settles the Homebox shapes ``server/api/entities.py`` relies on:

- ``/assets/{id}`` finds every holder of an asset ID, items, locations and archived
  items alike, and two entities can hold the same asset ID (Homebox doesn't refuse it).
- ``GET /entities/{id}`` works for a location as well as an item, carries
  ``entityType.isLocation``, ``archived`` and, with a photo, ``imageId``.
- ``GET /entities/{id}/path`` ends with the entity itself, for a location too.
- An unknown entity ID is a 404 from the lookup route.
"""

from __future__ import annotations

import uuid
from typing import Any

import httpx
import pytest

from homebox_companion import HomeboxClient, ItemCreate
from tests.conftest import ASSETS_DIR

pytestmark = pytest.mark.live

SHARED_TAG = "998-977"


async def _set_asset_id(client: HomeboxClient, token: str, entity_id: str, asset_id: str, **fields: Any) -> None:
    """Write an asset ID onto an entity (Homebox's PUT is a full replace, so echo it back)."""
    current = await client.get_item(token, entity_id)
    await client.update_item(
        token,
        entity_id,
        {
            "id": entity_id,
            "name": current["name"],
            "quantity": current.get("quantity", 1),
            "parentId": (current.get("parent") or {}).get("id"),
            "assetId": asset_id,
            **fields,
        },
    )


def _app_client(client: HomeboxClient, token: str) -> httpx.AsyncClient:
    from fastapi import FastAPI

    from server.api import entities as entities_module
    from server.dependencies import get_client, get_token

    app = FastAPI()
    app.include_router(entities_module.router)
    app.dependency_overrides[get_client] = lambda: client
    app.dependency_overrides[get_token] = lambda: token
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")


@pytest.mark.asyncio
async def test_lookups_find_archived_items_and_locations_with_photo_and_path(
    homebox_api_url: str,
    homebox_credentials: tuple[str, str],
    cleanup_items: list[str],
    cleanup_locations: list[str],
) -> None:
    async with HomeboxClient(base_url=homebox_api_url) as client:
        token = (await client.login(*homebox_credentials))["token"]

        room = await client.create_location(token, "Holder probe room")
        cleanup_locations.append(room["id"])
        shelf = await client.create_location(token, "Holder probe shelf", parent_id=room["id"])
        cleanup_locations.append(shelf["id"])
        drill = await client.create_item(token, ItemCreate(name="Holder probe drill", parentId=shelf["id"]))
        cleanup_items.append(drill["id"])
        photo = (ASSETS_DIR / "single_item_single_image.jpg").read_bytes()
        await client.upload_attachment(token, drill["id"], photo, "drill.jpg")

        await _set_asset_id(client, token, drill["id"], SHARED_TAG, archived=True)
        await _set_asset_id(client, token, shelf["id"], SHARED_TAG)

        async with _app_client(client, token) as app:
            holders = (await app.get(f"/entities/by-asset-id/a{SHARED_TAG.replace('-', '')}")).json()
            drill_entity = (await app.get(f"/entities/{drill['id']}")).json()
            shelf_entity = (await app.get(f"/entities/{shelf['id']}")).json()
            unknown = await app.get(f"/entities/{uuid.uuid4()}")

    print(f"\nholders: {holders}\ndrill: {drill_entity}\nshelf: {shelf_entity}\nunknown: {unknown.status_code}")

    assert holders["assetId"] == SHARED_TAG
    by_id = {holder["id"]: holder for holder in holders["holders"]}
    assert set(by_id) == {drill["id"], shelf["id"]}

    assert by_id[drill["id"]]["isLocation"] is False
    assert by_id[drill["id"]]["archived"] is True
    assert by_id[drill["id"]]["thumbnailId"]
    assert [seg["name"] for seg in by_id[drill["id"]]["path"]] == ["Holder probe room", "Holder probe shelf"]

    assert by_id[shelf["id"]]["isLocation"] is True
    assert [seg["name"] for seg in by_id[shelf["id"]]["path"]] == ["Holder probe room"]

    assert drill_entity == by_id[drill["id"]]
    assert shelf_entity == by_id[shelf["id"]]
    assert unknown.status_code == 404
