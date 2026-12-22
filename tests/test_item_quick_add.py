"""POST /items/quick-add: one call creates one item from the Quick-add draft (spec #42, ticket #108).

The Homebox client is a stub with Homebox's behaviour that matters here: create can't take an
Asset ID or extended fields (the follow-up PUT does), and a PUT is a full replace.
"""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI
from fastapi.testclient import TestClient

from server.services.asset_id_reader import AssetIdHolder
from tests.test_items_update import FULL_ITEM, _StubAssetIdReader

OLD_HOLDER = {**FULL_ITEM, "id": "old-1", "name": "Saw", "assetId": "001-044", "entityType": {"isLocation": False}}
HOLDER = AssetIdHolder(id="old-1", name="Saw", is_location=False)

DRAFT: dict[str, Any] = {
    "name": "Drill",
    "quantity": 2,
    "description": "Cordless",
    "locationId": "loc-1",
    "tagIds": ["tag-1", "stale-tag"],
    "assetId": "a1312",
    "manufacturer": "Bosch",
    "modelNumber": "GSR 12V",
    "serialNumber": "SN-1",
    "purchasePrice": 59.9,
    "purchaseFrom": "Hornbach",
    "notes": "Garage shelf",
    "barcode": "4006381333931",
}


class _Stub:
    """Homebox as the route sees it: items by id, every write recorded in order."""

    def __init__(self, *existing: dict[str, Any], fail_update_of: str | None = None) -> None:
        self.items = {e["id"]: dict(e) for e in existing}
        self.fail_update_of = fail_update_of
        self.log: list[tuple[str, str]] = []
        self.created: list[str] = []

    async def list_tags(self, token: str) -> list[dict[str, Any]]:
        return [{"id": "tag-1", "name": "Tools"}]

    async def create_item(self, token: str, item: Any) -> dict[str, Any]:
        item_id = f"new-{len(self.created) + 1}"
        self.created.append(item_id)
        self.log.append(("create", item_id))
        self.items[item_id] = {
            "id": item_id,
            "name": item.name,
            "quantity": item.quantity,
            "description": item.description,
            "assetId": "000-009",  # Homebox auto-assigns one at create
            "parent": {"id": item.parent_id},
            "tags": [{"id": t} for t in item.tag_ids or []],
            "fields": [],
        }
        return self.items[item_id]

    async def get_item(self, token: str, item_id: str) -> dict[str, Any]:
        return self.items[item_id]

    async def update_item(self, token: str, item_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        if self.fail_update_of == item_id:
            raise RuntimeError("Homebox said no")
        self.log.append(("update", item_id))
        self.items[item_id] = {**self.items[item_id], **payload, "id": item_id}
        return self.items[item_id]

    async def delete_item(self, token: str, item_id: str) -> None:
        self.log.append(("delete", item_id))
        del self.items[item_id]


def _make(stub: _Stub, holders: dict[int, AssetIdHolder] | None = None) -> TestClient:
    from server.api import item_quick_add as module
    from server.dependencies import get_asset_id_reader, get_client, get_token

    app = FastAPI()
    app.include_router(module.router)
    app.dependency_overrides[get_client] = lambda: stub
    app.dependency_overrides[get_token] = lambda: "t"
    app.dependency_overrides[get_asset_id_reader] = lambda: _StubAssetIdReader(holders or {})
    return TestClient(app)


def test_one_call_creates_the_item_with_every_field_and_the_barcode() -> None:
    stub = _Stub()

    response = _make(stub).post("/items/quick-add", json=DRAFT)

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["movedFrom"] is None
    item = body["item"]
    assert item["id"] == "new-1"
    assert (item["name"], item["quantity"], item["description"]) == ("Drill", 2, "Cordless")
    assert item["assetId"] == "001-312"
    assert (item["manufacturer"], item["modelNumber"], item["serialNumber"]) == ("Bosch", "GSR 12V", "SN-1")
    assert (item["purchasePrice"], item["purchaseFrom"], item["notes"]) == (59.9, "Hornbach", "Garage shelf")
    assert item["parentId"] == "loc-1"
    assert item["tagIds"] == ["tag-1"]  # the stale tag is filtered out
    assert [(f["name"], f["textValue"]) for f in item["fields"]] == [("Barcode", "4006381333931")]


def test_custom_fields_are_written_beside_the_barcode_and_blank_ones_dropped() -> None:
    stub = _Stub()
    draft = {**DRAFT, "customFields": {"Colour": "red", "Size": "  "}}

    response = _make(stub).post("/items/quick-add", json=draft)

    assert response.status_code == 200, response.text
    fields = {f["name"]: f["textValue"] for f in response.json()["item"]["fields"]}
    assert fields == {"Colour": "red", "Barcode": "4006381333931"}


def test_a_held_asset_id_is_refused_without_the_move_option_and_nothing_is_written() -> None:
    stub = _Stub(OLD_HOLDER)

    response = _make(stub, {1312: HOLDER}).post("/items/quick-add", json=DRAFT)

    assert response.status_code == 422
    assert response.json()["detail"] == "Asset ID 001-312 is already on item 'Saw'"
    assert stub.log == []


def test_the_move_option_clears_the_old_holder_then_creates_and_gives_the_new_item_the_number() -> None:
    stub = _Stub({**OLD_HOLDER, "assetId": "001-312"})

    response = _make(stub, {1312: HOLDER}).post("/items/quick-add", json={**DRAFT, "moveTagFrom": "old-1"})

    assert response.status_code == 200, response.text
    assert response.json()["movedFrom"] == {"id": "old-1", "name": "Saw", "isLocation": False}
    assert stub.log == [("update", "old-1"), ("create", "new-1"), ("update", "new-1")]
    assert stub.items["old-1"]["assetId"] == "000-000"
    assert stub.items["new-1"]["assetId"] == "001-312"


def test_the_move_option_for_someone_who_does_not_hold_the_number_is_a_conflict() -> None:
    stub = _Stub(OLD_HOLDER)

    response = _make(stub, {}).post("/items/quick-add", json={**DRAFT, "moveTagFrom": "old-1"})

    assert response.status_code == 409
    assert stub.log == []


def test_an_asset_id_in_the_automatic_zone_is_refused_even_with_the_move_option() -> None:
    stub = _Stub(OLD_HOLDER)

    for extra in ({}, {"moveTagFrom": "old-1"}):
        response = _make(stub).post("/items/quick-add", json={**DRAFT, "assetId": "999-000", **extra})
        assert response.status_code == 422
        assert response.json()["detail"] == "999-000 and up are automatic asset IDs"
    assert stub.log == []


def test_a_failed_field_put_deletes_the_new_item_and_puts_the_old_holders_number_back() -> None:
    stub = _Stub({**OLD_HOLDER, "assetId": "001-312"}, fail_update_of="new-1")

    response = _make(stub, {1312: HOLDER}).post("/items/quick-add", json={**DRAFT, "moveTagFrom": "old-1"})

    assert response.status_code == 502
    assert "Homebox said no" in response.json()["detail"]
    assert "nothing was saved" in response.json()["detail"].lower()
    assert list(stub.items) == ["old-1"]
    assert stub.items["old-1"]["assetId"] == "001-312"
    assert stub.log == [("update", "old-1"), ("create", "new-1"), ("delete", "new-1"), ("update", "old-1")]


def test_a_failed_field_put_without_a_move_just_deletes_the_new_item() -> None:
    stub = _Stub(fail_update_of="new-1")

    response = _make(stub).post("/items/quick-add", json=DRAFT)

    assert response.status_code == 502
    assert stub.items == {}


def test_a_barcode_that_is_not_a_gtin_is_refused_before_anything_is_written() -> None:
    stub = _Stub()

    response = _make(stub).post("/items/quick-add", json={**DRAFT, "barcode": "123"})

    assert response.status_code == 422
    assert stub.log == []


def test_only_a_name_and_a_location_are_needed() -> None:
    stub = _Stub()

    response = _make(stub).post("/items/quick-add", json={"name": "Cable", "locationId": "loc-1"})

    assert response.status_code == 200, response.text
    assert response.json()["item"]["assetId"] == "000-009"  # Homebox's own, untouched
    assert _make(stub).post("/items/quick-add", json={"name": "Cable"}).status_code == 422
