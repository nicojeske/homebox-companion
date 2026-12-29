"""``GET /api/locations/overview`` (spec #43, ticket #122), against an index built from ``FakeHomebox``."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from search_fakes import FakeHomebox

from homebox_companion.search.indexes import SearchIndexes


@pytest.fixture
def http(tmp_path: Path) -> TestClient:
    from server.api import locations as locations_module
    from server.dependencies import get_catch_all, get_client, get_search_indexes, get_token
    from server.services.catch_all import CatchAllLocations

    h = FakeHomebox()
    h.add_location("garage", "Garage")
    h.add_location("shelf", "Shelf", parent="garage")
    h.add_location("attic", "Attic")
    h.add_item("a", "Rope", parent="garage", image_id="pa")
    h.add_item("b", "Drill", parent="shelf", image_id="pb", fields={"Lent to": "Jonas"})
    h.add_item("c", "Saw", parent="shelf", archived=True)

    app = FastAPI()
    app.include_router(locations_module.router)
    app.dependency_overrides[get_client] = lambda: h
    app.dependency_overrides[get_token] = lambda: "fake-token"
    app.dependency_overrides[get_catch_all] = lambda: CatchAllLocations(tmp_path / "catch-all.json")
    indexes = SearchIndexes(tmp_path)  # one for all requests, as in the app: each saves to the same file
    app.dependency_overrides[get_search_indexes] = lambda: indexes
    return TestClient(app)


def test_overview_lists_every_location_with_its_facts(http: TestClient) -> None:
    with http:
        for _ in range(100):
            body = http.get("/locations/overview").json()
            if not body["status"]["refreshing"]:
                break
    by_id = {p["id"]: p for p in body["locations"]}
    assert set(by_id) == {"garage", "shelf", "attic"}
    assert by_id["garage"] == {
        "id": "garage",
        "name": "Garage",
        "parentId": None,
        "path": [{"id": "garage", "name": "Garage"}],
        "itemCount": 2,
        "lentCount": 1,
        "directCount": 1,
        "catchAll": False,
        "photos": [{"itemId": "b", "imageId": "pb"}, {"itemId": "a", "imageId": "pa"}],
    }
    assert by_id["shelf"]["parentId"] == "garage"
    assert [s["name"] for s in by_id["shelf"]["path"]] == ["Garage", "Shelf"]
    assert (by_id["shelf"]["itemCount"], by_id["shelf"]["lentCount"], by_id["shelf"]["directCount"]) == (1, 1, 1)
    assert by_id["shelf"]["photos"] == []  # only Rooms carry photos
    assert by_id["attic"]["itemCount"] == 0


def test_overview_is_not_taken_for_a_location_id(http: TestClient) -> None:
    with http:
        assert http.get("/locations/overview").status_code == 200
