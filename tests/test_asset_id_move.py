"""Tests for POST /asset-ids/move and /move/restore (spec #39, Move tag here)."""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI
from fastapi.testclient import TestClient

from homebox_companion.core.exceptions import HomeboxAPIError
from server.services.asset_id_reader import AssetIdHolder
from tests.test_items_update import FULL_ITEM, _StubAssetIdReader

LOCATION = {
    "id": "loc-1",
    "name": "Garage",
    "description": "Cold",
    "assetId": "000-044",
    "parent": {"id": "root"},
    "entityType": {"isLocation": True},
}
OLD_ITEM = {**FULL_ITEM, "id": "old-1", "name": "Saw", "assetId": "000-044", "entityType": {"isLocation": False}}
NEW_ITEM = {**FULL_ITEM, "id": "item-1", "assetId": "1000-005", "entityType": {"isLocation": False}}


class _Stub:
    def __init__(self, *entities: dict[str, Any], fail_on: str | None = None) -> None:
        self.entities = {e["id"]: dict(e) for e in entities}
        self.fail_on = fail_on
        self.writes: list[tuple[str, str]] = []

    async def get_item(self, token: str, entity_id: str) -> dict[str, Any]:
        if entity_id not in self.entities:
            raise HomeboxAPIError("nope", context={"status_code": 404})
        return self.entities[entity_id]

    def _set(self, entity_id: str, asset_id: str) -> None:
        if self.fail_on == entity_id:
            raise RuntimeError("write failed")
        self.entities[entity_id]["assetId"] = asset_id
        self.writes.append((entity_id, asset_id))

    async def update_item(self, token: str, item_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        assert payload["name"] == self.entities[item_id]["name"]
        self._set(item_id, payload["assetId"])
        return payload

    async def update_location_asset_id(self, token: str, location_id: str, asset_id: str) -> dict[str, Any]:
        self._set(location_id, asset_id)
        return {}


def _make(stub: _Stub, holders: dict[int, AssetIdHolder]) -> TestClient:
    from server.api import asset_id_move as module
    from server.dependencies import get_asset_id_reader, get_client, get_token

    app = FastAPI()
    app.include_router(module.router)
    app.dependency_overrides[get_client] = lambda: stub
    app.dependency_overrides[get_token] = lambda: "t"
    app.dependency_overrides[get_asset_id_reader] = lambda: _StubAssetIdReader(holders)
    return TestClient(app)


def _holder(entity: dict[str, Any]) -> AssetIdHolder:
    return AssetIdHolder(id=entity["id"], name=entity["name"], is_location=entity["entityType"]["isLocation"])


def test_move_from_an_item_clears_it_and_sets_the_new_item() -> None:
    stub = _Stub(OLD_ITEM, NEW_ITEM)
    client = _make(stub, {44: _holder(OLD_ITEM)})

    response = client.post("/asset-ids/move", json={"assetId": "a44", "itemId": "item-1"})

    assert response.status_code == 200
    assert response.json() == {
        "assetId": "000-044",
        "previousAssetId": 1_000_005,
        "holder": {"id": "old-1", "name": "Saw", "isLocation": False},
    }
    assert stub.writes == [("old-1", "000-000"), ("item-1", "000-044")]


def test_move_from_a_location_uses_the_location_write() -> None:
    stub = _Stub(LOCATION, NEW_ITEM)
    client = _make(stub, {44: _holder(LOCATION)})

    response = client.post("/asset-ids/move", json={"assetId": "000-044", "itemId": "item-1"})

    assert response.status_code == 200
    assert response.json()["holder"] == {"id": "loc-1", "name": "Garage", "isLocation": True}
    assert stub.writes == [("loc-1", "000-000"), ("item-1", "000-044")]


def test_move_without_an_item_only_clears_the_holder() -> None:
    stub = _Stub(OLD_ITEM)
    client = _make(stub, {44: _holder(OLD_ITEM)})

    response = client.post("/asset-ids/move", json={"assetId": "000-044"})

    assert response.status_code == 200
    assert response.json()["previousAssetId"] == 0
    assert stub.writes == [("old-1", "000-000")]


def test_move_puts_the_holder_back_when_the_second_write_fails() -> None:
    stub = _Stub(OLD_ITEM, NEW_ITEM, fail_on="item-1")
    client = _make(stub, {44: _holder(OLD_ITEM)})

    try:
        client.post("/asset-ids/move", json={"assetId": "000-044", "itemId": "item-1"})
    except RuntimeError:
        pass

    assert stub.writes == [("old-1", "000-000"), ("old-1", "000-044")]
    assert stub.entities["old-1"]["assetId"] == "000-044"


def test_move_refuses_when_nobody_holds_it_or_the_zone() -> None:
    stub = _Stub(NEW_ITEM)
    client = _make(stub, {})
    assert client.post("/asset-ids/move", json={"assetId": "000-044", "itemId": "item-1"}).status_code == 409
    assert client.post("/asset-ids/move", json={"assetId": "999-000", "itemId": "item-1"}).status_code == 422
    assert client.post("/asset-ids/move", json={"assetId": "000-000"}).status_code == 422
    assert client.post("/asset-ids/move", json={"assetId": "000-044", "itemId": "nope"}).status_code == 404
    assert stub.writes == []


def test_restore_puts_both_asset_ids_back() -> None:
    stub = _Stub({**OLD_ITEM, "assetId": ""}, {**NEW_ITEM, "assetId": "000-044"})
    client = _make(stub, {})

    response = client.post(
        "/asset-ids/move/restore",
        json={"assetId": "000-044", "itemId": "item-1", "previousAssetId": 1_000_005, "holderId": "old-1"},
    )

    assert response.status_code == 200
    assert stub.writes == [("item-1", "1000-005"), ("old-1", "000-044")]


def test_restore_a_location_holder() -> None:
    stub = _Stub({**LOCATION, "assetId": ""}, {**NEW_ITEM, "assetId": "000-044"})
    client = _make(stub, {})
    response = client.post(
        "/asset-ids/move/restore",
        json={"assetId": "000-044", "itemId": "item-1", "previousAssetId": 0, "holderId": "loc-1"},
    )
    assert response.status_code == 200
    assert stub.writes == [("item-1", "000-000"), ("loc-1", "000-044")]


def test_restore_without_an_item_only_gives_the_holder_its_number_back() -> None:
    stub = _Stub({**OLD_ITEM, "assetId": ""})
    client = _make(stub, {})
    response = client.post("/asset-ids/move/restore", json={"assetId": "000-044", "holderId": "old-1"})
    assert response.status_code == 200
    assert stub.writes == [("old-1", "000-044")]


def test_restore_refused_when_things_changed_since() -> None:
    changed_item = _Stub({**OLD_ITEM, "assetId": ""}, {**NEW_ITEM, "assetId": "000-400"})
    body = {"assetId": "000-044", "itemId": "item-1", "previousAssetId": 0, "holderId": "old-1"}
    assert _make(changed_item, {}).post("/asset-ids/move/restore", json=body).status_code == 409

    holder_retagged = _Stub(OLD_ITEM, {**NEW_ITEM, "assetId": "000-044"})
    assert _make(holder_retagged, {}).post("/asset-ids/move/restore", json=body).status_code == 409
    assert changed_item.writes == [] and holder_retagged.writes == []

    taken = _Stub({**OLD_ITEM, "assetId": ""})
    other = AssetIdHolder(id="x", name="Hammer", is_location=False)
    resp = _make(taken, {44: other}).post("/asset-ids/move/restore", json={"assetId": "000-044", "holderId": "old-1"})
    assert resp.status_code == 409
