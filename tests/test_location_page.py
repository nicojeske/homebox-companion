"""``GET /api/locations/{id}/page`` (spec #43, ticket #123), against an index built from ``FakeHomebox``."""

from __future__ import annotations

from datetime import date
from pathlib import Path
from unittest.mock import ANY

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from search_fakes import FakeHomebox

from homebox_companion.search.indexes import SearchIndexes


@pytest.fixture
def http(tmp_path: Path) -> TestClient:
    from server.api import cleanup as cleanup_module
    from server.api import locations as locations_module
    from server.dependencies import (
        get_catch_all,
        get_client,
        get_dismissals,
        get_local_date,
        get_search_indexes,
        get_token,
    )
    from server.services.catch_all import CatchAllLocations
    from server.services.dismissals import Dismissals

    h = FakeHomebox()
    h.add_tag("t-red", "Red")
    h.add_location("garage", "Garage", description="Cars and cold tools")
    h.add_location("shelf", "Shelf", parent="garage")
    h.add_location("hooks", "Hooks", parent="garage")
    h.add_location("attic", "Attic")
    h.add_item("rope", "rope", parent="garage", image_id="p-rope", assetId="000-007")
    h.add_item("axe", "Axe", parent="garage", tags=("t-red",))
    h.add_item("drill", "Drill", parent="shelf", image_id="p-drill", fields={"Lent to": "Jonas"})
    h.add_item("saw", "Saw", parent="shelf", archived=True)
    h.add_item("bag", "Bag", parent="garage")
    h.add_item("cord", "Cord", parent="bag")  # in a container item: directly in the garage

    app = FastAPI()
    app.include_router(locations_module.router)
    app.include_router(cleanup_module.router)
    dismissals = Dismissals(tmp_path / "dismissals.json")
    app.dependency_overrides[get_dismissals] = lambda: dismissals
    app.dependency_overrides[get_client] = lambda: h
    app.dependency_overrides[get_token] = lambda: "fake-token"
    indexes = SearchIndexes(tmp_path)  # one for all requests, as in the app: each saves to the same file
    app.dependency_overrides[get_search_indexes] = lambda: indexes
    app.dependency_overrides[get_catch_all] = lambda: CatchAllLocations(tmp_path / "catch-all.json")
    app.dependency_overrides[get_local_date] = lambda: date(2026, 12, 21)
    return TestClient(app)


def _page(http: TestClient, location_id: str, **params: str) -> dict:
    for _ in range(100):
        response = http.get(f"/locations/{location_id}/page", params=params)
        assert response.status_code == 200, response.text
        body = response.json()
        if not body["status"]["building"] and not body["status"]["refreshing"]:
            return body
    return body


def test_the_page_has_the_location_its_path_and_counts_over_everything_inside(http: TestClient) -> None:
    with http:
        body = _page(http, "shelf")
        garage = _page(http, "garage")
    assert body["location"] == {
        "id": "shelf",
        "name": "Shelf",
        "description": "",
        "path": [{"id": "garage", "name": "Garage"}, {"id": "shelf", "name": "Shelf"}],
        "catchAll": False,
    }
    assert body["counts"] == {"items": 1, "lent": 1, "gone": 1, "toFix": ANY}
    assert garage["location"]["description"] == "Cars and cold tools"
    assert garage["counts"] == {"items": 5, "lent": 1, "gone": 1, "toFix": ANY}


def test_sub_location_tiles_are_a_z_with_nested_counts_and_photos(http: TestClient) -> None:
    with http:
        body = _page(http, "garage")
    assert body["subLocations"] == [
        {"id": "hooks", "name": "Hooks", "nestedCount": 0, "toFix": 0, "catchAll": False, "photos": []},
        {
            "id": "shelf",
            "name": "Shelf",
            "nestedCount": 1,
            "toFix": ANY,
            "catchAll": False,
            "photos": [{"itemId": "drill", "imageId": "p-drill"}],
        },
    ]


def test_items_directly_here_a_z_with_asset_id_state_and_no_sub_location(http: TestClient) -> None:
    with http:
        body = _page(http, "garage")
    assert [i["name"] for i in body["items"]] == ["Axe", "Bag", "Cord", "rope"]
    rope = body["items"][3]
    assert rope["imageId"] == "p-rope"
    assert rope["assetId"] == "000-007"
    assert rope["state"]["status"] == "home"
    assert rope["subLocation"] is None
    assert body["items"][0]["imageId"] is None
    assert body["items"][0]["assetId"] is None


def test_each_item_carries_its_tags_and_its_own_location_for_bulk_actions(http: TestClient) -> None:
    with http:
        body = _page(http, "garage", include_sub="true")
    by_name = {i["name"]: i for i in body["items"]}
    assert by_name["Axe"]["tags"] == [{"id": "t-red", "name": "Red"}]
    assert by_name["Axe"]["locationId"] == "garage"
    assert by_name["rope"]["tags"] == []
    assert by_name["Drill"]["locationId"] == "shelf"
    # a container's contents are "directly here" for the page, but their parent is the container
    assert (by_name["Axe"]["parentId"], by_name["Cord"]["parentId"]) == ("garage", "bag")


def test_include_sub_adds_items_below_with_the_sub_location_each_is_in(http: TestClient) -> None:
    with http:
        body = _page(http, "garage", include_sub="true")
    by_name = {i["name"]: i for i in body["items"]}
    assert sorted(by_name) == ["Axe", "Bag", "Cord", "Drill", "rope"]
    assert by_name["Drill"]["subLocation"] == {"id": "shelf", "name": "Shelf"}
    assert by_name["Drill"]["state"]["status"] == "lent"
    assert by_name["Axe"]["subLocation"] is None


def test_gone_items_show_only_when_asked(http: TestClient) -> None:
    with http:
        hidden = _page(http, "shelf", include_sub="true")
        shown = _page(http, "shelf", show_gone="true")
    assert [i["name"] for i in hidden["items"]] == ["Drill"]
    assert [(i["name"], i["state"]["status"]) for i in shown["items"]] == [("Drill", "lent"), ("Saw", "gone")]


def test_a_malformed_id_is_404_on_every_location_route(http: TestClient) -> None:
    bad = "malformed-id"
    assert http.get(f"/locations/{bad}/page").status_code == 404
    assert http.get(f"/locations/{bad}").status_code == 404
    assert http.patch(f"/locations/{bad}", json={"name": "X"}).status_code == 404
    assert http.delete(f"/locations/{bad}").status_code == 404


def test_an_unknown_id_is_404(http: TestClient) -> None:
    with http:
        assert http.get("/locations/nowhere/page").status_code == 404
        assert http.get("/locations/rope/page").status_code == 404  # an item is not a place


def _item_problem_total(http: TestClient, scope: str) -> int:
    body = http.get("/cleanup", params={"in": scope}).json()
    return sum(body["counts"][kind] for kind in ("no_photo", "not_tagged", "vague_name", "catch_all"))


def test_to_fix_counts_the_open_item_problems_inside_and_matches_the_scoped_cleanup(http: TestClient) -> None:
    with http:
        garage = _page(http, "garage")
        shelf = _page(http, "shelf")
        hooks = _page(http, "hooks")
        assert garage["counts"]["toFix"] == _item_problem_total(http, "garage") > 0
        assert shelf["counts"]["toFix"] == _item_problem_total(http, "shelf")
        assert hooks["counts"]["toFix"] == 0


def test_each_item_and_tile_carries_its_open_problem_count(http: TestClient) -> None:
    with http:
        body = _page(http, "garage")
        tiles = {tile["id"]: tile["toFix"] for tile in body["subLocations"]}
        assert tiles == {"hooks": 0, "shelf": _item_problem_total(http, "shelf")}
        items = {item["id"]: item["problems"] for item in body["items"]}
        # drill has a photo but no asset tag and a one-word name; an item with nothing wrong has 0
        assert items["axe"] >= 1
        assert items["rope"] >= 1
        assert all(count >= 0 for count in items.values())


def test_a_dismissed_problem_does_not_count(http: TestClient) -> None:
    with http:
        before = _page(http, "garage")
        axe = {item["id"]: item["problems"] for item in before["items"]}["axe"]
        http.post("/cleanup/dismissals", json={"dismissals": [{"kind": "no_photo", "subject": ["axe"]}]})
        after = _page(http, "garage")
    assert {item["id"]: item["problems"] for item in after["items"]}["axe"] == axe - 1
    assert after["counts"]["toFix"] == before["counts"]["toFix"] - 1
