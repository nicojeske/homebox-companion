"""Tests for POST /items (create_items) — specifically the custom asset ID path.

Homebox's create endpoint can't accept `assetId` at all (confirmed against the
upstream Go source: `EntityCreate.AssetID` is tagged `json:"-"`), so a custom
asset ID can only ever be applied via the follow-up PUT that `create_items`
already does for extended fields. Two things this must get right:

1. A supplied asset ID must actually reach that follow-up PUT (it used to be
   silently dropped — `ItemInput` had no `asset_id` field at all).
2. When no custom ID is supplied, the follow-up PUT must still echo back
   whatever asset ID Homebox auto-assigned at create time — Homebox's own
   update is a full replace (`SetAssetID` is unconditional), so an omitted
   `assetId` key would wipe it back to zero.

There was previously no test at all for POST /items.
"""

from __future__ import annotations

from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from server.services.asset_id_reader import AssetIdHolder


class _StubHomeboxClient:
    """Minimal stand-in for HomeboxClient recording create/update calls."""

    def __init__(self, *, created_asset_id: str = "") -> None:
        self._next_id = 1
        self._created_asset_id = created_asset_id
        self._items: dict[str, dict[str, Any]] = {}
        self.create_calls: list[Any] = []
        self.update_calls: list[dict[str, Any]] = []

    async def create_item(self, token: str, item: Any) -> dict[str, Any]:
        self.create_calls.append(item)
        item_id = f"item-{self._next_id}"
        self._next_id += 1
        created = {
            "id": item_id,
            "name": item.name,
            "quantity": item.quantity,
            "description": item.description,
            "assetId": self._created_asset_id,
            "parent": {},
            "tags": [],
        }
        self._items[item_id] = created
        return created

    async def get_item(self, token: str, item_id: str) -> dict[str, Any]:
        return self._items[item_id]

    async def update_item(self, token: str, item_id: str, item_data: dict[str, Any]) -> dict[str, Any]:
        self.update_calls.append(item_data)
        self._items[item_id] = {**self._items[item_id], **item_data}
        return self._items[item_id]

    async def delete_item(self, token: str, item_id: str) -> None:
        del self._items[item_id]

    async def list_tags(self, token: str) -> list[dict[str, Any]]:
        return []


class _StubAssetIdReader:
    """Stand-in for AssetIdReader: ``holders`` maps an asset ID number to who holds it."""

    def __init__(self, holders: dict[int, AssetIdHolder] | None = None) -> None:
        self.holders = holders or {}

    async def holder(self, token: str, asset_id: int, *, exclude_id: str | None = None) -> AssetIdHolder | None:
        found = self.holders.get(asset_id)
        return None if found is None or found.id == exclude_id else found


def _make_client(
    holders: dict[int, AssetIdHolder] | None = None, **stub_kwargs: Any
) -> tuple[TestClient, _StubHomeboxClient]:
    from server.api import items as items_module
    from server.dependencies import get_asset_id_reader, get_client, get_token

    stub = _StubHomeboxClient(**stub_kwargs)
    reader = _StubAssetIdReader(holders)
    app = FastAPI()
    app.include_router(items_module.router)
    app.dependency_overrides[get_client] = lambda: stub
    app.dependency_overrides[get_token] = lambda: "fake-token"
    app.dependency_overrides[get_asset_id_reader] = lambda: reader
    return TestClient(app), stub


def test_create_with_custom_asset_id_applies_it() -> None:
    """A user-supplied asset ID must reach the follow-up PUT, overriding whatever
    Homebox auto-assigned at create time."""
    client, stub = _make_client(created_asset_id="000-005")

    response = client.post(
        "/items",
        json={"items": [{"name": "Drill", "asset_id": "a1110"}]},
    )

    assert response.status_code == 200
    assert len(stub.update_calls) == 1
    assert stub.update_calls[0]["assetId"] == "001-110"
    assert response.json()["created"][0]["assetId"] == "001-110"


def test_create_without_custom_asset_id_preserves_auto_assigned_one() -> None:
    """Regression test for the wipe bug: the extended-fields PUT must echo back
    the asset ID Homebox already auto-assigned, not omit the key entirely."""
    client, stub = _make_client(created_asset_id="000-007")

    response = client.post(
        "/items",
        json={"items": [{"name": "Drill", "manufacturer": "Acme"}]},
    )

    assert response.status_code == 200
    assert len(stub.update_calls) == 1
    assert stub.update_calls[0]["assetId"] == "000-007"


def test_create_with_no_extended_fields_and_no_asset_id_skips_the_update() -> None:
    """No asset ID, no extended/custom fields → no follow-up PUT should happen at all."""
    client, stub = _make_client(created_asset_id="000-009")

    response = client.post("/items", json={"items": [{"name": "Drill"}]})

    assert response.status_code == 200
    assert stub.update_calls == []


def test_create_leaves_item_with_whatever_homebox_assigned() -> None:
    """Item create no longer asks Homebox to assign asset IDs. An item that comes
    back without an asset ID (and with no custom one supplied) is simply created
    as-is, with no follow-up PUT."""
    client, stub = _make_client(created_asset_id="")

    response = client.post("/items", json={"items": [{"name": "Drill"}]})

    assert response.status_code == 200
    assert response.json()["created"][0]["assetId"] == ""
    assert stub.update_calls == []


def test_create_rejects_malformed_asset_id() -> None:
    client, _ = _make_client()

    response = client.post(
        "/items",
        json={"items": [{"name": "Drill", "asset_id": "not-an-asset-id"}]},
    )

    assert response.status_code == 422


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("a1110", "001-110"),
        ("1110", "001-110"),
        ("001-110", "001-110"),
    ],
)
def test_create_normalizes_various_asset_id_shapes(raw: str, expected: str) -> None:
    client, stub = _make_client(created_asset_id="000-001")

    response = client.post("/items", json={"items": [{"name": "Drill", "asset_id": raw}]})

    assert response.status_code == 200
    assert stub.update_calls[0]["assetId"] == expected


def test_create_refuses_automatic_zone_asset_id_before_creating_anything() -> None:
    client, stub = _make_client()

    response = client.post("/items", json={"items": [{"name": "Drill", "asset_id": "999-000"}]})

    assert response.status_code == 207
    assert response.json()["created"] == []
    assert response.json()["errors"] == ["Failed to create 'Drill': 999-000 and up are automatic asset IDs"]
    assert stub.create_calls == []


def test_create_refuses_asset_id_held_by_another_item_naming_the_holder() -> None:
    holders = {1110: AssetIdHolder(id="other", name="Saw", is_location=False)}
    client, stub = _make_client(holders)

    response = client.post("/items", json={"items": [{"name": "Drill", "asset_id": "001-110"}]})

    assert response.status_code == 207
    assert response.json()["errors"] == ["Failed to create 'Drill': Asset ID 001-110 is already on item 'Saw'"]
    assert stub.create_calls == []


def test_create_refuses_asset_id_held_by_a_location() -> None:
    holders = {1110: AssetIdHolder(id="loc", name="Garage", is_location=True)}
    client, _ = _make_client(holders)

    response = client.post("/items", json={"items": [{"name": "Drill", "asset_id": "a1110"}]})

    assert "already on location 'Garage'" in response.json()["errors"][0]


def test_create_refusal_does_not_stop_the_rest_of_the_batch() -> None:
    client, stub = _make_client()

    response = client.post(
        "/items",
        json={"items": [{"name": "Bad", "asset_id": "999-001"}, {"name": "Good", "asset_id": "000-050"}]},
    )

    assert [i["name"] for i in response.json()["created"]] == ["Good"]
    assert len(response.json()["errors"]) == 1
