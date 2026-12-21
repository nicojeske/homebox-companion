"""Tests for the scan router's lookups: who holds an asset ID, and what an entity ID is.

``GET /api/entities/by-asset-id/{asset_id}`` returns every holder of an asset ID (items,
locations and archived items, as Homebox's ``/assets/{id}`` finds them), each with its
photo and location path; ``GET /api/entities/{id}`` projects one entity the same way.
The Homebox shapes are the ones probed live in tests/test_entity_holders_live.py.
"""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI
from fastapi.testclient import TestClient

from homebox_companion.core.exceptions import HomeboxAPIError


class _StubHomeboxClient:
    """Stand-in for HomeboxClient: canned /assets hits, full entities and paths."""

    def __init__(
        self,
        hits: list[dict[str, Any]] | None = None,
        entities: dict[str, dict[str, Any]] | None = None,
        paths: dict[str, list[dict[str, Any]]] | None = None,
    ) -> None:
        self.hits = hits or []
        self.entities = entities or {}
        self.paths = paths or {}
        self.asset_calls: list[str] = []

    async def find_by_asset_id(self, token: str, asset_id: str) -> list[dict[str, Any]]:
        self.asset_calls.append(asset_id)
        return self.hits

    async def get_item(self, token: str, item_id: str) -> dict[str, Any]:
        if item_id not in self.entities:
            raise HomeboxAPIError("Get item failed", context={"status_code": 404})
        return self.entities[item_id]

    async def get_item_path(self, token: str, item_id: str) -> list[dict[str, Any]]:
        if item_id not in self.paths:
            raise RuntimeError("Homebox hiccup")
        return self.paths[item_id]


def _make_client(stub: _StubHomeboxClient) -> TestClient:
    from server.api import entities as entities_module
    from server.dependencies import get_client, get_token

    app = FastAPI()
    app.include_router(entities_module.router)
    app.dependency_overrides[get_client] = lambda: stub
    app.dependency_overrides[get_token] = lambda: "fake-token"
    return TestClient(app)


DRILL = {
    "id": "item-drill",
    "name": "Cordless Drill",
    "assetId": "001-281",
    "archived": True,
    "imageId": "att-drill",
    "entityType": {"isLocation": False},
    "parent": {"id": "loc-shelf", "name": "Top shelf"},
}
DRILL_PATH = [
    {"type": "location", "id": "loc-garage", "name": "Garage"},
    {"type": "location", "id": "loc-shelf", "name": "Top shelf"},
    {"type": "item", "id": "item-drill", "name": "Cordless Drill"},
]
SHELF = {
    "id": "loc-shelf",
    "name": "Top shelf",
    "assetId": "001-281",
    "archived": False,
    "entityType": {"isLocation": True},
    "parent": {"id": "loc-garage", "name": "Garage"},
}
SHELF_PATH = [
    {"type": "location", "id": "loc-garage", "name": "Garage"},
    {"type": "location", "id": "loc-shelf", "name": "Top shelf"},
]


def _summary(entity: dict[str, Any]) -> dict[str, Any]:
    """An /assets/{id} hit: id, name, assetId, archived and entityType, no photo."""
    return {key: entity[key] for key in ("id", "name", "assetId", "archived", "entityType")}


def test_holders_lists_every_item_and_location_with_photo_and_path() -> None:
    stub = _StubHomeboxClient(
        hits=[_summary(DRILL), _summary(SHELF)],
        entities={"item-drill": DRILL, "loc-shelf": SHELF},
        paths={"item-drill": DRILL_PATH, "loc-shelf": SHELF_PATH},
    )

    response = _make_client(stub).get("/entities/by-asset-id/a1281")

    assert response.status_code == 200
    assert stub.asset_calls == ["001-281"]
    assert response.json() == {
        "assetId": "001-281",
        "holders": [
            {
                "id": "item-drill",
                "name": "Cordless Drill",
                "isLocation": False,
                "archived": True,
                "assetId": "001-281",
                "quantity": 1,
                "thumbnailId": "att-drill",
                "path": [{"id": "loc-garage", "name": "Garage"}, {"id": "loc-shelf", "name": "Top shelf"}],
                "state": {
                    "status": "gone",
                    "loan": None,
                    "gone": {"reason": None, "date": None, "buyer": None, "price": None},
                },
            },
            {
                "id": "loc-shelf",
                "name": "Top shelf",
                "isLocation": True,
                "archived": False,
                "assetId": "001-281",
                "quantity": 1,
                "thumbnailId": None,
                "path": [{"id": "loc-garage", "name": "Garage"}],
                "state": None,
            },
        ],
    }


def test_an_item_holder_carries_its_loan_for_the_mini_stamp() -> None:
    lent = {
        **DRILL,
        "archived": False,
        "fields": [
            {"name": "Lent to", "textValue": "Mia", "type": "text"},
            {"name": "Due back", "textValue": "2026-12-21", "type": "text"},
        ],
    }
    stub = _StubHomeboxClient(hits=[_summary(lent)], entities={"item-drill": lent}, paths={"item-drill": DRILL_PATH})

    response = _make_client(stub).get("/entities/by-asset-id/001-281", headers={"X-Local-Date": "2026-12-21"})

    state = response.json()["holders"][0]["state"]
    assert state["status"] == "lent"
    assert state["loan"]["lentTo"] == "Mia"
    assert state["loan"]["dueToday"] is True


def test_holders_of_an_asset_id_on_nothing_is_empty() -> None:
    response = _make_client(_StubHomeboxClient()).get("/entities/by-asset-id/001-312")

    assert response.status_code == 200
    assert response.json() == {"assetId": "001-312", "holders": []}


def test_holders_of_an_unreadable_asset_id_is_a_422() -> None:
    stub = _StubHomeboxClient()

    response = _make_client(stub).get("/entities/by-asset-id/not-a-tag")

    assert response.status_code == 422
    assert stub.asset_calls == []


def test_holder_whose_details_fail_keeps_its_summary() -> None:
    # The /assets hit is enough to name the holder; a failed entity or path fetch
    # only loses the photo and the path.
    stub = _StubHomeboxClient(hits=[_summary(DRILL)])

    response = _make_client(stub).get("/entities/by-asset-id/001-281")

    assert response.status_code == 200
    assert response.json()["holders"] == [
        {
            "id": "item-drill",
            "name": "Cordless Drill",
            "isLocation": False,
            "archived": True,
            "assetId": "001-281",
            "quantity": 1,
            "thumbnailId": None,
            "path": [],
            "state": {
                "status": "gone",
                "loan": None,
                "gone": {"reason": None, "date": None, "buyer": None, "price": None},
            },
        }
    ]


def test_entity_says_whether_an_id_is_an_item_or_a_location() -> None:
    stub = _StubHomeboxClient(
        entities={"item-drill": DRILL, "loc-shelf": SHELF},
        paths={"item-drill": DRILL_PATH, "loc-shelf": SHELF_PATH},
    )
    client = _make_client(stub)

    item = client.get("/entities/item-drill").json()
    location = client.get("/entities/loc-shelf").json()

    assert (item["isLocation"], item["thumbnailId"], [p["name"] for p in item["path"]]) == (
        False,
        "att-drill",
        ["Garage", "Top shelf"],
    )
    assert (location["isLocation"], location["name"], [p["name"] for p in location["path"]]) == (
        True,
        "Top shelf",
        ["Garage"],
    )


def test_unknown_entity_is_a_404() -> None:
    response = _make_client(_StubHomeboxClient()).get("/entities/0b9f5c1e-0000-4000-8000-000000000000")

    assert response.status_code == 404
