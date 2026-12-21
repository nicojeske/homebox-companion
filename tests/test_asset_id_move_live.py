"""Live check of Move tag here against Homebox 0.26.1 (spec #39, ticket #79).

A location holds a tag number; moving it onto an item clears the location (000-000, which
Homebox reads back as no asset ID) and sets the item; Undo puts both back.
"""

from __future__ import annotations

import httpx
import pytest

from homebox_companion import HomeboxClient, ItemCreate
from tests.test_entity_holders_live import _set_asset_id

pytestmark = pytest.mark.live

TAG = "998-955"


def _app_client(client: HomeboxClient, token: str) -> httpx.AsyncClient:
    from fastapi import FastAPI

    from server.api import asset_id_move as module
    from server.dependencies import get_asset_id_reader, get_client, get_token
    from server.services.asset_id_reader import AssetIdReader

    app = FastAPI()
    app.include_router(module.router)
    app.dependency_overrides[get_client] = lambda: client
    app.dependency_overrides[get_token] = lambda: token
    app.dependency_overrides[get_asset_id_reader] = lambda: AssetIdReader(client)
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")


def _assert_kept(after: dict, before: dict) -> None:
    """Every field of the location but its Asset ID survives (the entity PUT is a full replace)."""
    assert after["name"] == before["name"]
    assert after["description"] == "keep me"
    assert after["notes"] == "back wall"
    assert [t["id"] for t in after["tags"]] == [t["id"] for t in before["tags"]]
    assert [(f["id"], f["textValue"]) for f in after["fields"]] == [(f["id"], f["textValue"]) for f in before["fields"]]
    assert after["entityType"]["isLocation"] is True


@pytest.mark.asyncio
async def test_move_from_a_location_and_undo(
    homebox_api_url: str,
    homebox_credentials: tuple[str, str],
    cleanup_items: list[str],
    cleanup_locations: list[str],
) -> None:
    async with HomeboxClient(base_url=homebox_api_url) as client:
        token = (await client.login(*homebox_credentials))["token"]
        room = await client.create_location(token, "Move probe room")
        cleanup_locations.append(room["id"])
        drill = await client.create_item(token, ItemCreate(name="Move probe drill", parentId=room["id"]))
        cleanup_items.append(drill["id"])
        tag = await client.create_tag(token, "Move probe tag")
        await _set_asset_id(
            client,
            token,
            room["id"],
            TAG,
            description="keep me",
            notes="back wall",
            tagIds=[tag["id"]],
            fields=[{"name": "Shelf", "type": "text", "textValue": "B"}],
        )
        before = await client.get_item(token, room["id"])
        assert before["notes"] == "back wall" and before["fields"], before

        async with _app_client(client, token) as app:
            moved = await app.post("/asset-ids/move", json={"assetId": TAG, "itemId": drill["id"]})
            assert moved.status_code == 200, moved.text
            body = moved.json()
            assert body["holder"] == {"id": room["id"], "name": "Move probe room", "isLocation": True}

            assert (await client.get_item(token, drill["id"]))["assetId"] == TAG
            old = await client.get_item(token, room["id"])
            assert old["assetId"] in ("", None)
            _assert_kept(old, before)

            undo = await app.post(
                "/asset-ids/move/restore",
                json={
                    "assetId": TAG,
                    "itemId": drill["id"],
                    "previousAssetId": body["previousAssetId"],
                    "holderId": room["id"],
                },
            )
            assert undo.status_code == 200, undo.text

        restored = await client.get_item(token, room["id"])
        assert restored["assetId"] == TAG
        _assert_kept(restored, before)
        back = (await client.get_item(token, drill["id"]))["assetId"]
        assert back != TAG
