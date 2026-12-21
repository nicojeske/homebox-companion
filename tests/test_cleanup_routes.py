"""``/api/cleanup`` routes (spec #45, ticket #147)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from search_fakes import FakeHomebox

from homebox_companion.search import SearchIndex
from server.services.catch_all import CatchAllLocations
from server.services.dismissals import Dismissals

GOOD: dict[str, Any] = {"image_id": "att", "assetId": "000-123"}


async def _http(tmp_path: Path) -> TestClient:
    from server.api import cleanup
    from server.dependencies import get_catch_all, get_client, get_dismissals, get_search_index, get_token

    homebox = FakeHomebox()
    homebox.add_location("garage", "Garage")
    homebox.add_location("shelf", "Shelf", parent="garage")
    homebox.add_item("kabel", "Kabel", parent="garage", assetId="")
    homebox.add_item("drill", "Bosch drill 18V", parent="shelf", **GOOD)
    homebox.add_item("lent", "Hedge trimmer", parent="shelf", assetId="000-124", fields={"Lent to": "Anna"})
    index = SearchIndex("group-1")
    await index.refresh(homebox, "token")
    app = FastAPI()
    app.include_router(cleanup.router)
    app.dependency_overrides[get_client] = lambda: homebox
    app.dependency_overrides[get_token] = lambda: "fake-token"
    app.dependency_overrides[get_search_index] = lambda: index
    catch_all, dismissals = CatchAllLocations(tmp_path / "c.json"), Dismissals(tmp_path / "d.json")
    app.dependency_overrides[get_catch_all] = lambda: catch_all
    app.dependency_overrides[get_dismissals] = lambda: dismissals
    return TestClient(app)


@pytest.mark.asyncio
async def test_counts_rooms_and_the_dismissed_count(tmp_path: Path) -> None:
    http = await _http(tmp_path)

    body = http.get("/cleanup").json()

    assert body["counts"] == {
        "no_photo": 2,
        "not_tagged": 1,
        "vague_name": 1,
        "catch_all": 0,
        "duplicate": 0,
        "shared_asset_id": 0,
        "location": 0,
        "messy_tag": 0,
    }
    assert body["total"] == 4
    assert body["rooms"]["no_photo"] == [{"id": "garage", "name": "Garage", "count": 2}]
    assert (body["dismissed"], body["building"]) == (0, False)


@pytest.mark.asyncio
async def test_in_scopes_the_counts_and_the_rows(tmp_path: Path) -> None:
    http = await _http(tmp_path)

    assert http.get("/cleanup", params={"in": "shelf"}).json()["counts"]["no_photo"] == 1
    rows = http.get("/cleanup/items", params={"kind": "no_photo", "in": "shelf"}).json()["rows"]
    assert [row["itemId"] for row in rows] == ["lent"]
    assert http.get("/cleanup", params={"in": "nowhere"}).status_code == 404


@pytest.mark.asyncio
async def test_rows_carry_the_fields_a_list_shows(tmp_path: Path) -> None:
    http = await _http(tmp_path)

    rows = http.get("/cleanup/items", params={"kind": "vague_name", "room": "garage"}).json()["rows"]

    assert rows == [
        {
            "kind": "vague_name",
            "itemId": "kabel",
            "name": "Kabel",
            "imageId": None,
            "assetId": "",
            "path": ["Garage"],
            "room": {"id": "garage", "name": "Garage"},
            "reason": "generic word",
            "reasonKind": "generic_word",
            "sharedWith": 0,
        }
    ]
    assert http.get("/cleanup/items", params={"kind": "bogus"}).status_code == 422


@pytest.mark.asyncio
async def test_dismiss_list_and_restore_each_take_a_list(tmp_path: Path) -> None:
    http = await _http(tmp_path)
    entries = [{"kind": "no_photo", "subject": ["kabel"]}, {"kind": "vague_name", "subject": ["kabel"]}]

    assert http.post("/cleanup/dismissals", json={"dismissals": entries}).json() == {"count": 2}
    assert http.get("/cleanup").json()["counts"]["no_photo"] == 1
    listed = http.get("/cleanup/dismissals").json()["dismissals"]
    assert [(d["kind"], d["subject"]) for d in listed] == [("no_photo", ["kabel"]), ("vague_name", ["kabel"])]
    assert listed[1]["note"] == "kabel"  # a Vague name dismissal remembers the name
    assert http.get("/cleanup/dismissals").json()["names"] == {"kabel": "Kabel"}  # names come with the list

    assert http.request("DELETE", "/cleanup/dismissals", json={"dismissals": entries}).json() == {"count": 0}
    assert http.get("/cleanup").json()["counts"]["no_photo"] == 2


@pytest.mark.asyncio
async def test_a_malformed_dismissal_is_a_422_and_stores_nothing(tmp_path: Path) -> None:
    http = await _http(tmp_path)
    bad = {"dismissals": [{"kind": "no_photo", "subject": ["kabel"]}, {"kind": "duplicate", "subject": ["a"]}]}

    assert http.post("/cleanup/dismissals", json=bad).status_code == 422
    assert http.get("/cleanup/dismissals").json() == {"dismissals": [], "names": {}}


@pytest.mark.asyncio
async def test_the_item_problems_route_hides_dismissed_problems_and_names_the_vague_reason(tmp_path: Path) -> None:
    from server.api import item_problems

    http = await _http(tmp_path)
    http.app.include_router(item_problems.router)
    http.post("/cleanup/dismissals", json={"dismissals": [{"kind": "no_photo", "subject": ["kabel"]}]})

    body = http.get("/items/kabel/problems").json()

    assert body["problems"] == ["not_tagged", "vague_name"]
    assert body["dismissed"] == ["no_photo"]
    assert body["vagueReason"] == {"kind": "generic_word", "text": "generic word", "sharedWith": 0}
    assert body["catchAll"] is None
    assert http.get("/items/drill/problems").json()["vagueReason"] is None


@pytest.mark.asyncio
async def test_groups_list_a_desk_kinds_groups_and_follow_dismissals_and_scope(tmp_path: Path) -> None:
    http = await _http(tmp_path)
    assert http.get("/cleanup/groups", params={"kind": "duplicate"}).json() == {"groups": []}
    assert http.get("/cleanup/groups", params={"kind": "nonsense"}).status_code == 422

    from server.dependencies import get_search_index

    index = http.app.dependency_overrides[get_search_index]()
    homebox = http.app.dependency_overrides[__import__("server.dependencies", fromlist=["get_client"]).get_client]()
    homebox.add_item("twin", "Bosch drill 18V", parent="garage", **GOOD)
    await index.refresh(homebox, "token")

    body = http.get("/cleanup/groups", params={"kind": "duplicate"}).json()
    assert [g["id"] for g in body["groups"]] == ["drill"]
    group = body["groups"][0]
    assert group["reasons"] == ["name"]
    assert [(m["itemId"], m["name"], m["path"]) for m in group["members"]] == [
        ("drill", "Bosch drill 18V", ["Garage", "Shelf"]),
        ("twin", "Bosch drill 18V", ["Garage"]),
    ]
    assert http.get("/cleanup").json()["counts"]["duplicate"] == 1
    assert len(http.get("/cleanup/groups", params={"kind": "duplicate", "in": "shelf"}).json()["groups"]) == 1
    assert http.get("/cleanup/groups", params={"kind": "duplicate", "in": "nope"}).status_code == 404

    pair = {"kind": "duplicate", "subject": ["twin", "drill"]}
    http.post("/cleanup/dismissals", json={"dismissals": [pair]})
    assert http.get("/cleanup/groups", params={"kind": "duplicate"}).json() == {"groups": []}
    http.request("DELETE", "/cleanup/dismissals", json={"dismissals": [pair]})
    assert len(http.get("/cleanup/groups", params={"kind": "duplicate"}).json()["groups"]) == 1


@pytest.mark.asyncio
async def test_location_groups_name_places_and_count_in_the_overview(tmp_path: Path) -> None:
    http = await _http(tmp_path)
    from server.dependencies import get_client, get_search_index

    index = http.app.dependency_overrides[get_search_index]()
    homebox = http.app.dependency_overrides[get_client]()
    homebox.add_location("attic", "Attic", parent="garage")
    homebox.add_location("loft", "Lofts", parent="garage")
    homebox.add_location("loft2", "Loft", parent="garage")
    homebox.add_item("fan", "Fan", parent="loft", **GOOD)
    homebox.add_item("lamp", "Lamp", parent="loft2", **GOOD)
    await index.refresh(homebox, "token")

    body = http.get("/cleanup/groups", params={"kind": "location"}).json()

    assert [(g["id"], g["reasons"], [p["id"] for p in g["places"]], g["members"]) for g in body["groups"]] == [
        ("attic", ["empty"], ["attic"], []),
        ("loft", ["name"], ["loft2", "loft"], []),
    ]
    assert body["groups"][1]["places"][0] == {
        "id": "loft2",
        "name": "Loft",
        "path": ["Garage", "Loft"],
        "itemCount": 1,
        "goneCount": 0,
        "subCount": 0,
    }
    overview = http.get("/cleanup").json()
    assert overview["counts"]["location"] == 2
    assert overview["total"] == sum(overview["counts"].values())
    assert len(http.get("/cleanup/groups", params={"kind": "location", "in": "attic"}).json()["groups"]) == 1
    http.post("/cleanup/dismissals", json={"dismissals": [{"kind": "empty_location", "subject": ["attic"]}]})
    assert [g["id"] for g in http.get("/cleanup/groups", params={"kind": "location"}).json()["groups"]] == ["loft"]


@pytest.mark.asyncio
async def test_a_place_in_a_set_counts_its_sub_locations(tmp_path: Path) -> None:
    """A location that holds only a sub-location is not empty (the label and Delete read it)."""
    http = await _http(tmp_path)
    from server.dependencies import get_client, get_search_index

    index = http.app.dependency_overrides[get_search_index]()
    homebox = http.app.dependency_overrides[get_client]()
    homebox.add_location("shelf_b", "Shelf B", parent="garage")
    homebox.add_location("shelf_b2", "Shelf B ", parent="garage")
    homebox.add_location("box", "Box 3", parent="shelf_b")
    homebox.add_item("fan", "Fan", parent="shelf_b2", **GOOD)
    await index.refresh(homebox, "token")

    body = http.get("/cleanup/groups", params={"kind": "location"}).json()

    sets = [g for g in body["groups"] if g["reasons"] == ["name"]]
    places = {p["id"]: p for p in sets[0]["places"]}
    assert places["shelf_b"]["subCount"] == 1
    assert places["shelf_b2"]["subCount"] == 0
