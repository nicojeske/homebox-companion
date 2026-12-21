"""The Catch-all location flag through the location routes (spec #43, ticket #131)."""

from __future__ import annotations

from datetime import date
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from search_fakes import FakeHomebox

from homebox_companion.search import SearchIndex
from server.services.catch_all import CatchAllLocations


async def _app(homebox: FakeHomebox, store: CatchAllLocations) -> TestClient:
    from server.api import locations
    from server.dependencies import get_catch_all, get_client, get_local_date, get_search_index, get_token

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
    app.dependency_overrides[get_catch_all] = lambda: store
    return TestClient(app)


def _house() -> FakeHomebox:
    homebox = FakeHomebox()
    homebox.add_location("house", "House")
    homebox.add_location("garage", "Garage", parent="house", description="Cars")
    homebox.add_location("shelf", "Shelf B", parent="garage")
    return homebox


@pytest.mark.asyncio
async def test_patching_catch_all_flags_and_unflags_without_touching_the_location(tmp_path: Path) -> None:
    homebox = _house()
    store = CatchAllLocations(tmp_path / "c.json")
    http = await _app(homebox, store)
    before = dict(homebox.locations["garage"])

    assert http.patch("/locations/garage", json={"catch_all": True}).status_code == 200
    assert await store.flagged("group-1") == {"garage"}
    assert homebox.locations["garage"] == before

    assert http.patch("/locations/garage", json={"catch_all": False}).status_code == 200
    assert await store.flagged("group-1") == set()


@pytest.mark.asyncio
async def test_catch_all_can_be_patched_together_with_a_rename(tmp_path: Path) -> None:
    homebox = _house()
    store = CatchAllLocations(tmp_path / "c.json")
    http = await _app(homebox, store)

    response = http.patch("/locations/garage", json={"name": "Workshop", "catch_all": True})

    assert response.status_code == 200
    assert homebox.locations["garage"]["name"] == "Workshop"
    assert await store.flagged("group-1") == {"garage"}


@pytest.mark.asyncio
async def test_flagging_an_unknown_location_is_404(tmp_path: Path) -> None:
    store = CatchAllLocations(tmp_path / "c.json")
    http = await _app(_house(), store)

    assert http.patch("/locations/nope", json={"catch_all": True}).status_code == 404
    assert await store.flagged("group-1") == set()


@pytest.mark.asyncio
async def test_overview_and_page_carry_the_flag(tmp_path: Path) -> None:
    store = CatchAllLocations(tmp_path / "c.json")
    await store.set_flag("group-1", "garage", True)
    http = await _app(_house(), store)

    overview = {e["id"]: e for e in http.get("/locations/overview").json()["locations"]}
    assert overview["garage"]["catchAll"] is True
    assert overview["shelf"]["catchAll"] is False  # inherited by items, not shown on sub-locations

    page = http.get("/locations/garage/page").json()
    assert page["location"]["catchAll"] is True
    assert [t["catchAll"] for t in page["subLocations"]] == [False]
    house = http.get("/locations/house/page").json()
    assert house["location"]["catchAll"] is False
    assert [t["catchAll"] for t in house["subLocations"]] == [True]


@pytest.mark.asyncio
async def test_a_flag_of_a_location_that_no_longer_exists_is_dropped_on_read(tmp_path: Path) -> None:
    store = CatchAllLocations(tmp_path / "c.json")
    await store.set_flag("group-1", "garage", True)
    await store.set_flag("group-1", "vanished", True)
    http = await _app(_house(), store)

    http.get("/locations/overview")

    assert await store.flagged("group-1") == {"garage"}


@pytest.mark.asyncio
async def test_deleting_a_flagged_location_drops_its_flag_at_once(tmp_path: Path) -> None:
    store = CatchAllLocations(tmp_path / "c.json")
    await store.set_flag("group-1", "shelf", True)
    http = await _app(_house(), store)

    assert http.delete("/locations/shelf").status_code == 204

    assert await store.flagged("group-1") == set()


@pytest.mark.asyncio
async def test_a_refused_delete_keeps_the_flag(tmp_path: Path) -> None:
    store = CatchAllLocations(tmp_path / "c.json")
    await store.set_flag("group-1", "garage", True)
    http = await _app(_house(), store)

    assert http.delete("/locations/garage").status_code == 409

    assert await store.flagged("group-1") == {"garage"}
