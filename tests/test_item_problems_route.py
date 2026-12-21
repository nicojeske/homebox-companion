"""``GET /api/items/{item_id}/problems`` (spec #42, ticket #106)."""

from __future__ import annotations

import tempfile
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from search_fakes import FakeHomebox

from homebox_companion.search import SearchIndex
from server.services.dismissals import Dismissals


async def _client(homebox: FakeHomebox) -> TestClient:
    from server.api import item_problems
    from server.dependencies import get_client, get_dismissals, get_search_index, get_token

    index = SearchIndex("group-1")
    await index.refresh(homebox, "token")
    app = FastAPI()
    app.include_router(item_problems.router)
    dismissals = Dismissals(Path(tempfile.mkdtemp()) / "dismissals.json")
    app.dependency_overrides[get_dismissals] = lambda: dismissals
    app.dependency_overrides[get_client] = lambda: homebox
    app.dependency_overrides[get_token] = lambda: "fake-token"
    app.dependency_overrides[get_search_index] = lambda: index
    return TestClient(app)


@pytest.mark.asyncio
async def test_returns_the_open_hints_of_one_item() -> None:
    homebox = FakeHomebox()
    homebox.add_location("loc", "Garage")
    homebox.add_item("x", "Kabel", parent="loc", image_id="att-1", assetId="000-123")
    homebox.add_item("ok", "Bosch drill 18V", parent="loc", image_id="att-2", assetId="000-124")
    http = await _client(homebox)

    assert http.get("/items/x/problems").json() == {
        "problems": ["vague_name"],
        "catchAll": None,
        "dismissed": [],
        "vagueReason": {"kind": "generic_word", "text": "generic word", "sharedWith": 0},
        "duplicateGroup": [],
        "sharedAssetId": None,
    }
    assert http.get("/items/ok/problems").json() == {
        "problems": [],
        "catchAll": None,
        "dismissed": [],
        "vagueReason": None,
        "duplicateGroup": [],
        "sharedAssetId": None,
    }


@pytest.mark.asyncio
async def test_names_the_items_of_the_duplicate_group_it_is_in() -> None:
    homebox = FakeHomebox()
    for n in ("b", "a"):
        homebox.add_item(n, "USB-C Kabel", image_id="att", assetId="000-123")
    homebox.add_item("c", "Router", image_id="att", assetId="000-124")
    http = await _client(homebox)

    assert http.get("/items/a/problems").json()["duplicateGroup"] == ["a", "b"]
    assert http.get("/items/c/problems").json()["duplicateGroup"] == []


@pytest.mark.asyncio
async def test_a_stale_catch_all_id_is_dropped_on_read(tmp_path) -> None:
    from server.dependencies import get_catch_all
    from server.services.catch_all import CatchAllLocations

    homebox = FakeHomebox()
    homebox.add_location("loc", "Garage misc")
    homebox.add_item("a", "Bosch drill 18V", parent="loc", image_id="x", assetId="000-123")
    store = CatchAllLocations(tmp_path / "catch-all.json")
    await store.set_flag("group-1", "loc", True)
    await store.set_flag("group-1", "vanished", True)
    http = await _client(homebox)
    http.app.dependency_overrides[get_catch_all] = lambda: store

    http.get("/items/a/problems")

    assert await store.flagged("group-1") == {"loc"}


@pytest.mark.asyncio
async def test_the_flag_is_kept_under_the_key_of_the_index_the_route_reads(tmp_path) -> None:
    """A flag set through the location routes is found by the item check: the store's group key is
    the one the request's search index has."""
    from homebox_companion.search.indexes import SearchIndexes
    from server.api import locations
    from server.dependencies import get_catch_all
    from server.services.catch_all import CatchAllLocations

    homebox = FakeHomebox()
    homebox.add_location("loc", "Garage misc")
    homebox.add_item("a", "Bosch drill 18V", parent="loc", image_id="x", assetId="000-123")
    store = CatchAllLocations(tmp_path / "catch-all.json")
    http = await _client(homebox)
    http.app.include_router(locations.router)
    http.app.dependency_overrides[get_catch_all] = lambda: store
    index = await SearchIndexes(tmp_path / "snapshots").for_token(homebox, "fake-token")  # ty: ignore[invalid-argument-type]

    assert http.patch("/locations/loc", json={"catch_all": True}).status_code == 200

    assert await store.flagged(index.group_id) == {"loc"}
    assert http.get("/items/a/problems").json()["catchAll"] == {"id": "loc", "name": "Garage misc"}


@pytest.mark.asyncio
async def test_unknown_item_is_404() -> None:
    http = await _client(FakeHomebox())
    assert http.get("/items/nope/problems").status_code == 404


@pytest.mark.asyncio
async def test_catch_all_hint_names_the_flagged_location_for_items_in_or_below_it(tmp_path) -> None:
    from server.dependencies import get_catch_all
    from server.services.catch_all import CatchAllLocations

    homebox = FakeHomebox()
    homebox.add_location("loc", "Garage misc")
    homebox.add_location("shelf", "Shelf", parent="loc")
    homebox.add_location("other", "Attic")
    for item_id, name, parent, asset_id in (
        ("a", "Bosch drill 18V", "loc", "000-123"),
        ("b", "Hedge trimmer", "shelf", "000-124"),
        ("c", "Soldering iron", "other", "000-125"),
    ):
        homebox.add_item(item_id, name, parent=parent, image_id="x", assetId=asset_id)
    store = CatchAllLocations(tmp_path / "catch-all.json")
    await store.set_flag("group-1", "loc", True)
    http = await _client(homebox)
    http.app.dependency_overrides[get_catch_all] = lambda: store

    assert http.get("/items/a/problems").json() == {
        "problems": ["catch_all"],
        "catchAll": {"id": "loc", "name": "Garage misc"},
        "dismissed": [],
        "vagueReason": None,
        "duplicateGroup": [],
        "sharedAssetId": None,
    }
    assert http.get("/items/b/problems").json()["catchAll"] == {"id": "loc", "name": "Garage misc"}
    assert http.get("/items/c/problems").json() == {
        "problems": [],
        "catchAll": None,
        "dismissed": [],
        "vagueReason": None,
        "duplicateGroup": [],
        "sharedAssetId": None,
    }
