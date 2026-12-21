"""``POST/PATCH/DELETE /api/locations`` through the location service (spec #43, ticket #120)."""

from __future__ import annotations

from datetime import date

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from search_fakes import FakeHomebox

from homebox_companion.search import SearchIndex, search
from homebox_companion.search.query import SearchQuery

ZONE = {"id": "f-zone", "type": "text", "name": "Zone", "textValue": "north", "numberValue": 0}


async def _app(homebox: FakeHomebox) -> tuple[TestClient, SearchIndex]:
    from server.api import locations
    from server.dependencies import get_client, get_local_date, get_search_index, get_token

    index = SearchIndex("group-1")
    await index.refresh(homebox, "token")

    async def heard(token: str, write: object) -> None:
        await index.apply(homebox, token, write)  # ty: ignore[invalid-argument-type]

    homebox.write_listener = heard
    app = FastAPI()
    app.include_router(locations.router)
    app.dependency_overrides[get_client] = lambda: homebox
    app.dependency_overrides[get_token] = lambda: "fake-token"
    app.dependency_overrides[get_search_index] = lambda: index
    app.dependency_overrides[get_local_date] = lambda: date(2026, 12, 21)
    return TestClient(app), index


def _house() -> FakeHomebox:
    homebox = FakeHomebox()
    homebox.add_location("house", "House")
    homebox.add_location(
        "garage",
        "Garage",
        parent="house",
        assetId="000-777",
        notes="North wall",
        fields=[dict(ZONE)],
        description="Cars",
    )
    homebox.add_location("shelf", "Shelf B", parent="garage")
    homebox.add_location("attic", "Attic", parent="house")
    return homebox


# -- create ---------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_create_makes_a_top_level_location_or_one_under_a_parent_and_search_sees_it() -> None:
    homebox = _house()
    http, index = await _app(homebox)

    top = http.post("/locations", json={"name": "Shed"})
    nested = http.post("/locations", json={"name": "Crate", "description": "Tools", "parent_id": "attic"})

    assert top.status_code == nested.status_code == 200
    assert nested.json()["name"] == "Crate"
    assert nested.json()["description"] == "Tools"
    assert homebox.locations[nested.json()["id"]]["parent"] == "attic"
    assert homebox.locations[top.json()["id"]]["parent"] is None
    assert [loc.name for loc in index.location_path(nested.json()["id"])] == ["House", "Attic", "Crate"]


@pytest.mark.asyncio
async def test_create_refuses_a_blank_name_and_a_parent_that_is_missing_or_an_item() -> None:
    homebox = _house()
    homebox.add_item("drill", "Drill", parent="garage")
    http, _ = await _app(homebox)

    assert http.post("/locations", json={"name": "  "}).status_code == 422
    assert http.post("/locations", json={"name": "X", "parent_id": "nope"}).status_code == 404
    assert http.post("/locations", json={"name": "X", "parent_id": "drill"}).status_code == 422
    assert not [w for w in homebox.written if w.startswith("create")]


# -- update (merge) -------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_rename_keeps_asset_id_notes_custom_fields_description_and_parent() -> None:
    homebox = _house()
    http, index = await _app(homebox)

    response = http.patch("/locations/garage", json={"name": "Workshop"})

    assert response.status_code == 200
    assert response.json()["name"] == "Workshop"
    garage = homebox.locations["garage"]
    assert (garage["name"], garage["assetId"], garage["notes"], garage["description"]) == (
        "Workshop",
        "000-777",
        "North wall",
        "Cars",
    )
    assert garage["fields"] == [ZONE]
    assert garage["parent"] == "house"
    assert index.locations["garage"].name == "Workshop"


@pytest.mark.asyncio
async def test_description_can_be_changed_and_cleared() -> None:
    homebox = _house()
    http, _ = await _app(homebox)

    http.patch("/locations/garage", json={"description": "Tools and bikes"})
    assert homebox.locations["garage"]["description"] == "Tools and bikes"
    http.patch("/locations/garage", json={"description": ""})
    assert homebox.locations["garage"]["description"] == ""
    assert homebox.locations["garage"]["name"] == "Garage"


@pytest.mark.asyncio
async def test_parent_only_change_moves_it_and_touches_nothing_else_null_means_top_level() -> None:
    homebox = _house()
    http, index = await _app(homebox)

    assert http.patch("/locations/garage", json={"parent_id": "attic"}).status_code == 200
    garage = homebox.locations["garage"]
    assert garage["parent"] == "attic"
    assert (garage["name"], garage["assetId"], garage["notes"], garage["fields"]) == (
        "Garage",
        "000-777",
        "North wall",
        [ZONE],
    )
    assert [loc.name for loc in index.location_path("shelf")] == ["House", "Attic", "Garage", "Shelf B"]

    assert http.patch("/locations/garage", json={"parent_id": None}).status_code == 200
    assert homebox.locations["garage"]["parent"] is None
    assert homebox.locations["garage"]["assetId"] == "000-777"
    assert [loc.name for loc in index.location_path("shelf")] == ["Garage", "Shelf B"]


@pytest.mark.asyncio
async def test_a_patch_without_parent_id_leaves_the_parent_alone() -> None:
    homebox = _house()
    http, _ = await _app(homebox)

    http.patch("/locations/shelf", json={"name": "Shelf C"})

    assert homebox.locations["shelf"]["parent"] == "garage"


@pytest.mark.asyncio
async def test_update_refuses_an_empty_change_a_blank_name_and_unknown_things() -> None:
    homebox = _house()
    homebox.add_item("drill", "Drill", parent="garage")
    http, _ = await _app(homebox)

    assert http.patch("/locations/garage", json={}).status_code == 422
    assert http.patch("/locations/garage", json={"name": " "}).status_code == 422
    assert http.patch("/locations/nope", json={"name": "X"}).status_code == 404
    assert http.patch("/locations/drill", json={"name": "X"}).status_code == 404  # an item is not a location
    assert http.patch("/locations/garage", json={"parent_id": "nope"}).status_code == 404
    assert http.patch("/locations/garage", json={"parent_id": "drill"}).status_code == 422
    assert homebox.written == []


# -- move guard -----------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_moving_a_location_under_itself_or_any_descendant_is_refused_with_409() -> None:
    homebox = _house()
    http, _ = await _app(homebox)

    for target in ("garage", "shelf"):
        response = http.patch("/locations/garage", json={"parent_id": target})
        assert response.status_code == 409, target
    assert homebox.locations["garage"]["parent"] == "house"
    assert homebox.written == []


@pytest.mark.asyncio
async def test_the_move_guard_reads_homebox_not_a_stale_index() -> None:
    homebox = _house()
    http, index = await _app(homebox)
    homebox.locations["attic"]["parent"] = "shelf"  # moved in Homebox's own UI; the index has not heard

    response = http.patch("/locations/garage", json={"parent_id": "attic"})

    assert response.status_code == 409
    assert index.locations["attic"].parent_id == "house"


def test_put_no_longer_exists() -> None:
    from server.api import locations

    assert not [r for r in locations.router.routes if "PUT" in getattr(r, "methods", ())]


# -- delete guard ---------------------------------------------------------------------------


def _gone(homebox: FakeHomebox, item_id: str, parent: str) -> None:
    homebox.add_item(item_id, item_id.title(), parent=parent, archived=True, fields={"Gone reason": "Lost"})


@pytest.mark.asyncio
async def test_delete_of_an_empty_location_works_and_search_forgets_it() -> None:
    homebox = _house()
    http, index = await _app(homebox)

    response = http.delete("/locations/attic")

    assert response.status_code == 204
    assert "attic" not in homebox.locations
    assert "attic" not in index.locations


@pytest.mark.asyncio
async def test_delete_is_refused_with_409_naming_the_counts_for_sub_locations_items_and_archived_items() -> None:
    homebox = _house()
    homebox.add_item("drill", "Drill", parent="garage")
    homebox.add_item("saw", "Saw", parent="garage")
    _gone(homebox, "sold", "garage")
    http, _ = await _app(homebox)

    response = http.delete("/locations/garage")

    assert response.status_code == 409
    assert response.json()["detail"] == "Garage still holds 3 items and 1 sub-location"
    assert "garage" in homebox.locations
    assert not [w for w in homebox.written if w.startswith("delete")]


@pytest.mark.asyncio
async def test_delete_refuses_a_location_with_only_an_archived_item_or_only_a_sub_location() -> None:
    homebox = _house()
    _gone(homebox, "old", "attic")
    http, _ = await _app(homebox)

    assert http.delete("/locations/attic").json()["detail"] == "Attic still holds 1 item"
    assert http.delete("/locations/house").json()["detail"] == "House still holds 2 sub-locations"


@pytest.mark.asyncio
async def test_delete_of_an_unknown_location_or_an_item_is_404() -> None:
    homebox = _house()
    homebox.add_item("drill", "Drill", parent="garage")
    http, _ = await _app(homebox)

    assert http.delete("/locations/nope").status_code == 404
    assert http.delete("/locations/drill").status_code == 404
    assert "drill" in homebox.items


# -- delete with move_gone_to ---------------------------------------------------------------


@pytest.mark.asyncio
async def test_move_gone_to_moves_the_gone_items_staying_gone_then_deletes() -> None:
    homebox = _house()
    _gone(homebox, "sold", "attic")
    _gone(homebox, "lost", "attic")
    http, index = await _app(homebox)

    response = http.delete("/locations/attic", params={"move_gone_to": "garage"})

    assert response.status_code == 204
    assert "attic" not in homebox.locations
    for item_id in ("sold", "lost"):
        full = await homebox.get_item("t", item_id)
        assert full["parent"]["id"] == "garage"
        assert full["archived"] is True
        assert [f["textValue"] for f in full["fields"] if f["name"] == "Gone reason"] == ["Lost"]
        assert index.items[item_id].parent_id == "garage"
        assert index.items[item_id].gone


@pytest.mark.asyncio
async def test_move_gone_to_refuses_and_moves_nothing_when_a_live_item_or_sub_location_is_inside() -> None:
    homebox = _house()
    _gone(homebox, "lost", "garage")
    homebox.add_item("drill", "Drill", parent="garage")
    http, _ = await _app(homebox)

    live = http.delete("/locations/garage", params={"move_gone_to": "attic"})
    only_sub = http.delete("/locations/house", params={"move_gone_to": "attic"})

    assert live.status_code == 409
    assert live.json()["detail"] == "Garage still holds 1 item that is not gone and 1 sub-location"
    assert only_sub.status_code == 409
    assert homebox.items["lost"]["parent_id"] == "garage"
    assert homebox.written == []


@pytest.mark.asyncio
async def test_move_gone_to_needs_a_location_that_is_not_the_one_being_deleted_or_inside_it() -> None:
    homebox = _house()
    _gone(homebox, "lost", "attic")
    homebox.add_item("drill", "Drill", parent="garage")
    http, _ = await _app(homebox)

    assert http.delete("/locations/attic", params={"move_gone_to": "nope"}).status_code == 404
    assert http.delete("/locations/attic", params={"move_gone_to": "drill"}).status_code == 422
    assert http.delete("/locations/attic", params={"move_gone_to": "attic"}).status_code == 409
    assert homebox.written == []


@pytest.mark.asyncio
async def test_move_gone_to_with_nothing_inside_just_deletes() -> None:
    homebox = _house()
    http, _ = await _app(homebox)

    assert http.delete("/locations/attic", params={"move_gone_to": "garage"}).status_code == 204
    assert "attic" not in homebox.locations


@pytest.mark.asyncio
async def test_a_location_that_fills_up_during_the_moves_is_not_deleted() -> None:
    homebox = _house()
    _gone(homebox, "lost", "attic")
    http, _ = await _app(homebox)
    original = homebox.update_item

    async def someone_adds_an_item(token: str, item_id: str, payload: dict) -> dict:
        result = await original(token, item_id, payload)
        homebox.add_item("late", "Late", parent="attic")
        return result

    homebox.update_item = someone_adds_an_item

    response = http.delete("/locations/attic", params={"move_gone_to": "garage"})

    assert response.status_code == 409
    assert "attic" in homebox.locations


@pytest.mark.asyncio
async def test_after_create_rename_move_and_delete_search_shows_names_paths_and_counts_at_once() -> None:
    homebox = _house()
    homebox.add_item("drill", "Drill", parent="shelf")
    http, index = await _app(homebox)

    def place(location_id: str) -> tuple[str, list[str], int]:
        entry = next(e for e in index.location_entries() if e.location.id == location_id)
        return (
            entry.location.name,
            [s.name for s in entry.path][:-1],
            entry.item_count,
        )  # the path ends with the place itself

    assert place("shelf") == ("Shelf B", ["House", "Garage"], 1)
    http.patch("/locations/garage", json={"name": "Workshop"})
    assert place("shelf") == ("Shelf B", ["House", "Workshop"], 1)
    http.patch("/locations/shelf", json={"parent_id": "attic"})
    assert place("shelf") == ("Shelf B", ["House", "Attic"], 1)
    assert place("attic")[2] == 1
    assert place("garage")[2] == 0
    hit = search(index, SearchQuery(q="drill"))
    assert [seg.name for seg in index.path(hit.hits[0].item)] == ["House", "Attic", "Shelf B"]
