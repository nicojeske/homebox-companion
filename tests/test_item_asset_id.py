"""Tests for POST /items/{id}/asset-id and /restore (spec #39, Tag an existing item)."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from fastapi import FastAPI
from fastapi.testclient import TestClient

from server.services.asset_id_reader import AssetIdHolder
from tests.test_items_update import FULL_ITEM, _StubAssetIdReader, _StubHomeboxClient


def _make(
    item: dict[str, Any], holders: Mapping[int, AssetIdHolder | list[AssetIdHolder]] | None = None
) -> tuple[TestClient, _StubHomeboxClient]:
    from server.api import item_asset_id as module
    from server.dependencies import get_asset_id_reader, get_client, get_token

    stub = _StubHomeboxClient(item)
    app = FastAPI()
    app.include_router(module.router)
    app.dependency_overrides[get_client] = lambda: stub
    app.dependency_overrides[get_token] = lambda: "t"
    app.dependency_overrides[get_asset_id_reader] = lambda: _StubAssetIdReader(holders)
    return TestClient(app), stub


def test_put_keeps_other_fields_and_reports_previous() -> None:
    client, stub = _make({**FULL_ITEM, "assetId": "1000-005"})

    response = client.post("/items/item-1/asset-id", json={"assetId": "a312"})

    assert response.status_code == 200
    assert response.json() == {"assetId": "000-312", "previousAssetId": 1_000_005, "previousSharedWith": []}
    payload = stub.update_calls[0]
    assert payload["assetId"] == "000-312"
    assert payload["name"] == "Cordless Drill"
    assert payload["fields"] == FULL_ITEM["fields"]
    assert payload["tagIds"] == ["tag-1"]


def test_put_refuses_automatic_zone_and_held() -> None:
    holder = AssetIdHolder(id="other", name="Saw", is_location=False)
    client, stub = _make(FULL_ITEM, {312: holder})

    assert client.post("/items/item-1/asset-id", json={"assetId": "999-000"}).status_code == 422
    held = client.post("/items/item-1/asset-id", json={"assetId": "000-312"})
    assert held.status_code == 422
    assert "Saw" in held.json()["detail"]
    assert stub.update_calls == []


def test_put_requires_an_asset_id() -> None:
    client, _ = _make(FULL_ITEM)
    assert client.post("/items/item-1/asset-id", json={"assetId": ""}).status_code == 422
    assert client.post("/items/item-1/asset-id", json={"assetId": "000-000"}).status_code == 422


def test_restore_puts_an_automatic_zone_number_back() -> None:
    client, stub = _make({**FULL_ITEM, "assetId": "000-312"})

    response = client.post("/items/item-1/asset-id/restore", json={"assetId": "000-312", "previousAssetId": 1_000_005})

    assert response.status_code == 200
    assert stub.update_calls[0]["assetId"] == "1000-005"
    assert stub.update_calls[0]["name"] == "Cordless Drill"


def test_restore_to_no_asset_id_writes_zero() -> None:
    client, stub = _make({**FULL_ITEM, "assetId": "000-312"})
    response = client.post("/items/item-1/asset-id/restore", json={"assetId": "000-312", "previousAssetId": 0})
    assert response.status_code == 200
    assert stub.update_calls[0]["assetId"] == "000-000"


def test_restore_refused_when_the_item_changed_since() -> None:
    client, stub = _make({**FULL_ITEM, "assetId": "000-400"})
    response = client.post("/items/item-1/asset-id/restore", json={"assetId": "000-312", "previousAssetId": 44})
    assert response.status_code == 409
    assert stub.update_calls == []


def test_restore_refused_when_the_old_tag_was_taken() -> None:
    holder = AssetIdHolder(id="other", name="Saw", is_location=False)
    client, stub = _make({**FULL_ITEM, "assetId": "000-312"}, {44: holder})
    response = client.post("/items/item-1/asset-id/restore", json={"assetId": "000-312", "previousAssetId": 44})
    assert response.status_code == 409
    assert stub.update_calls == []


KNIFE = AssetIdHolder(id="knife", name="Chef Knife", is_location=False)


def test_put_names_who_else_held_the_previous_number() -> None:
    client, _ = _make({**FULL_ITEM, "assetId": "000-007"}, {7: KNIFE})

    response = client.post("/items/item-1/asset-id", json={"assetId": "000-030"})

    assert response.json()["previousSharedWith"] == ["knife"]


def test_restore_puts_back_a_number_that_was_shared_before() -> None:
    client, stub = _make({**FULL_ITEM, "assetId": "000-030"}, {7: KNIFE})

    response = client.post(
        "/items/item-1/asset-id/restore",
        json={"assetId": "000-030", "previousAssetId": 7, "previousSharedWith": ["knife"]},
    )

    assert response.status_code == 200, response.text
    assert stub.update_calls[0]["assetId"] == "000-007"


def test_restore_refused_when_someone_new_took_a_shared_number() -> None:
    saw = AssetIdHolder(id="saw", name="Saw", is_location=False)
    client, stub = _make({**FULL_ITEM, "assetId": "000-030"}, {7: [KNIFE, saw]})

    response = client.post(
        "/items/item-1/asset-id/restore",
        json={"assetId": "000-030", "previousAssetId": 7, "previousSharedWith": ["knife"]},
    )

    assert response.status_code == 409
    assert "Saw" in response.json()["detail"]
    assert stub.update_calls == []
