"""Live check of the one-call item save against Homebox 0.26.1 (spec #42, ticket #108).

Create with every field and the Barcode, Move tag here, and the rollback when the field PUT
fails, each with the search index hearing of the writes as ``server/app.py`` wires it.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import httpx
import pytest

from homebox_companion import HomeboxClient, ItemCreate
from homebox_companion.search.indexes import SearchIndexes
from tests.test_entity_holders_live import _set_asset_id

pytestmark = pytest.mark.live

TAG = "998-960"
BARCODE = "4006381333931"


def _app_client(client: HomeboxClient, token: str, data: Path) -> tuple[httpx.AsyncClient, SearchIndexes]:
    from fastapi import FastAPI

    from server.api import item_quick_add as module
    from server.dependencies import get_asset_id_reader, get_client, get_token
    from server.services.asset_id_reader import AssetIdReader

    indexes = SearchIndexes(data / "search")

    async def write_through(token: str, write: Any) -> None:
        await indexes.write_through(client, token, write)

    client.write_listener = write_through
    app = FastAPI()
    app.include_router(module.router)
    app.dependency_overrides[get_client] = lambda: client
    app.dependency_overrides[get_token] = lambda: token
    app.dependency_overrides[get_asset_id_reader] = lambda: AssetIdReader(client)
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test", timeout=60), indexes


@pytest.mark.asyncio
async def test_create_move_tag_and_rollback(
    homebox_api_url: str,
    homebox_credentials: tuple[str, str],
    cleanup_items: list[str],
    cleanup_locations: list[str],
    tmp_path: Path,
) -> None:
    async with HomeboxClient(base_url=homebox_api_url) as client:
        token = (await client.login(*homebox_credentials))["token"]
        room = await client.create_location(token, "Quick-add probe room")
        cleanup_locations.append(room["id"])
        holder = await client.create_item(token, ItemCreate(name="Quick-add old holder", parentId=room["id"]))
        cleanup_items.append(holder["id"])
        tag = await client.create_tag(token, "Quick-add probe tag")
        await _set_asset_id(client, token, holder["id"], TAG)

        app, indexes = _app_client(client, token, tmp_path)
        index = indexes.get(await client.current_group_id(token))
        draft = {
            "name": "Quick-add probe drill",
            "quantity": 2,
            "description": "Cordless",
            "locationId": room["id"],
            "tagIds": [tag["id"]],
            "assetId": TAG,
            "manufacturer": "Bosch",
            "modelNumber": "GSR",
            "serialNumber": "SN-9",
            "purchasePrice": 59.9,
            "purchaseFrom": "Hornbach",
            "notes": "Shelf A",
            "barcode": BARCODE,
        }
        async with app:
            # A held number without the move option: refused, nothing created.
            refused = await app.post("/items/quick-add", json=draft)
            assert refused.status_code == 422, refused.text

            # Rollback: the field PUT of the new item fails; the holder keeps (gets back) its number.
            real_update = client.update_item

            async def failing_update(token: str, item_id: str, data: dict[str, Any]) -> dict[str, Any]:
                if item_id != holder["id"]:
                    raise RuntimeError("forced failure")
                return await real_update(token, item_id, data)

            client.update_item = failing_update
            try:
                failed = await app.post("/items/quick-add", json={**draft, "moveTagFrom": holder["id"]})
            finally:
                client.update_item = real_update
            assert failed.status_code == 502, failed.text
            assert "forced failure" in failed.json()["detail"]
            assert (await client.get_item(token, holder["id"]))["assetId"] == TAG
            found = await client.list_items(token, query="Quick-add probe drill")
            assert found["items"] == []
            assert not [i for i in index.items.values() if i.name == "Quick-add probe drill"]

            # Create with the move option.
            saved = await app.post("/items/quick-add", json={**draft, "moveTagFrom": holder["id"]})
            assert saved.status_code == 200, saved.text
            item = saved.json()["item"]
            cleanup_items.append(item["id"])
            assert saved.json()["movedFrom"]["id"] == holder["id"]

            full = await client.get_item(token, item["id"])
            assert (full["name"], full["quantity"], full["description"]) == ("Quick-add probe drill", 2, "Cordless")
            assert full["assetId"] == TAG
            assert (full["manufacturer"], full["modelNumber"], full["serialNumber"]) == ("Bosch", "GSR", "SN-9")
            assert (full["purchasePrice"], full["purchaseFrom"], full["notes"]) == (59.9, "Hornbach", "Shelf A")
            assert full["parent"]["id"] == room["id"]
            assert [t["id"] for t in full["tags"]] == [tag["id"]]
            assert [(f["name"], f["textValue"]) for f in full["fields"]] == [("Barcode", BARCODE)]
            assert (await client.get_item(token, holder["id"]))["assetId"] in ("", None, "000-000")

            # The index heard of both writes.
            assert index.items[item["id"]].name == "Quick-add probe drill"
            assert index.items[item["id"]].asset_id == TAG
            assert not index.items[holder["id"]].asset_id
