"""Shared asset ID (spec #45, Cleanup; ticket #159): detection in the problems service and the
``/cleanup/shared-asset-id`` writes."""

from __future__ import annotations

from pathlib import Path
from typing import TYPE_CHECKING, Any, cast

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from search_fakes import FakeHomebox

from homebox_companion.search import SearchIndex
from server.services.catch_all import CatchAllLocations
from server.services.cleanup import Cleanup
from server.services.dismissals import Dismissals, dismissal

if TYPE_CHECKING:
    from homebox_companion import HomeboxClient

PHOTO: dict[str, Any] = {"image_id": "att"}


def _homebox() -> FakeHomebox:
    h = FakeHomebox()
    h.add_location("garage", "Garage")
    h.add_location("shelf", "Shelf", parent="garage")
    h.add_location("cellar", "Cellar", assetId="000-044")
    h.add_item("a", "Drill", parent="garage", assetId="000-044", **PHOTO)
    h.add_item("b", "Saw", parent="shelf", assetId="000-044", **PHOTO)
    h.add_item("g", "Old lamp", parent="garage", assetId="000-044", archived=True, **PHOTO)
    h.add_item("solo", "Hammer", parent="garage", assetId="000-045", **PHOTO)
    h.add_item("auto1", "Tape", parent="garage", assetId="1000-005", **PHOTO)
    h.add_item("auto2", "Glue", parent="garage", assetId="1000-005", **PHOTO)
    h.add_item("none1", "Pen", parent="garage", assetId="", **PHOTO)
    h.add_item("none2", "Pencil", parent="garage", assetId="", **PHOTO)
    h.add_item("zero1", "Ruler", parent="garage", assetId="000-000", **PHOTO)
    h.add_item("zero2", "Level", parent="garage", assetId="000-000", **PHOTO)
    return h


async def _locations(homebox: FakeHomebox) -> dict[str, str]:
    return {k: v["assetId"] for k, v in homebox.locations.items() if v.get("assetId")}


async def _cleanup(tmp_path: Path, homebox: FakeHomebox | None = None):
    homebox = homebox or _homebox()
    index = SearchIndex("group-1")
    await index.refresh(homebox, "token")
    store = Dismissals(tmp_path / "dismissals.json")

    async def locations() -> dict[str, str]:
        return await _locations(homebox)

    cleanup = Cleanup(store, CatchAllLocations(tmp_path / "catch-all.json"), locations)
    return cleanup, index, store, homebox


@pytest.mark.asyncio
async def test_a_tag_number_held_twice_is_one_group_with_gone_items_and_locations(tmp_path: Path) -> None:
    cleanup, index, _, _ = await _cleanup(tmp_path)

    groups = await cleanup.groups(index, "shared_asset_id")

    assert [g.id for g in groups] == ["000-044"]
    assert sorted((m.item_id, m.is_location, m.gone) for m in groups[0].members) == [
        ("a", False, False),
        ("b", False, False),
        ("cellar", True, False),
        ("g", False, True),
    ]
    assert (await cleanup.overview(index)).counts["shared_asset_id"] == 1


@pytest.mark.asyncio
async def test_automatic_and_empty_asset_ids_are_never_flagged(tmp_path: Path) -> None:
    cleanup, index, _, _ = await _cleanup(tmp_path)

    ids = [g.id for g in await cleanup.groups(index, "shared_asset_id")]

    assert ids == ["000-044"]  # not 1000-005, not "", not 000-000


@pytest.mark.asyncio
async def test_scope_keeps_groups_with_a_member_inside(tmp_path: Path) -> None:
    cleanup, index, _, _ = await _cleanup(tmp_path)

    assert (await cleanup.overview(index, "shelf")).counts["shared_asset_id"] == 1
    assert (await cleanup.overview(index, "cellar")).counts["shared_asset_id"] == 1
    assert (await cleanup.overview(index, "garage")).counts["shared_asset_id"] == 1


@pytest.mark.asyncio
async def test_leave_it_dismisses_the_number_and_the_item_knows(tmp_path: Path) -> None:
    cleanup, index, _, _ = await _cleanup(tmp_path)
    state = await cleanup.item(index, "a")
    assert state is not None and state.shared_asset_id == "000-044"
    assert state.shared_with == 4

    await cleanup.dismiss(index, [dismissal("shared_asset_id", "000-044")])

    assert await cleanup.groups(index, "shared_asset_id") == []
    state = await cleanup.item(index, "a")
    assert state is not None and state.shared_asset_id == "000-044" and state.shared_dismissed


@pytest.mark.asyncio
async def test_a_solo_item_has_no_membership(tmp_path: Path) -> None:
    cleanup, index, _, _ = await _cleanup(tmp_path)

    state = await cleanup.item(index, "solo")

    assert state is None or state.shared_asset_id == ""


@pytest.mark.asyncio
async def test_without_a_location_source_only_items_hold(tmp_path: Path) -> None:
    h = _homebox()
    index = SearchIndex("group-1")
    await index.refresh(h, "token")
    cleanup = Cleanup(Dismissals(tmp_path / "d.json"), CatchAllLocations(tmp_path / "c.json"))

    [group] = await cleanup.groups(index, "shared_asset_id")

    assert {m.item_id for m in group.members} == {"a", "b", "g"}


# -- routes ---------------------------------------------------------------------------------


async def _http(tmp_path: Path) -> tuple[TestClient, FakeHomebox]:
    from server.api import cleanup, item_problems
    from server.dependencies import get_catch_all, get_client, get_dismissals, get_search_index, get_token

    homebox = _homebox()
    index = SearchIndex("group-1")
    await index.refresh(homebox, "token")
    app = FastAPI()
    app.include_router(cleanup.router)
    app.include_router(item_problems.router)
    app.dependency_overrides[get_client] = lambda: homebox
    app.dependency_overrides[get_token] = lambda: "fake-token"
    app.dependency_overrides[get_search_index] = lambda: index
    catch_all, dismissals = CatchAllLocations(tmp_path / "c.json"), Dismissals(tmp_path / "d.json")
    app.dependency_overrides[get_catch_all] = lambda: catch_all
    app.dependency_overrides[get_dismissals] = lambda: dismissals
    return TestClient(app), homebox


def _asset_ids(homebox: FakeHomebox) -> dict[str, str]:
    held = {i: item["assetId"] for i, item in homebox.items.items() if i in ("a", "b", "g")}
    held.update({i: loc.get("assetId", "") for i, loc in homebox.locations.items() if loc.get("assetId")})
    return held


@pytest.mark.asyncio
async def test_groups_route_lists_holders_with_location_and_gone_flags(tmp_path: Path) -> None:
    http, _ = await _http(tmp_path)

    body = http.get("/cleanup", params={}).json()
    group = http.get("/cleanup/groups", params={"kind": "shared_asset_id"}).json()["groups"][0]

    assert body["counts"]["shared_asset_id"] == 1
    assert group["id"] == "000-044"
    flags = {m["itemId"]: (m["isLocation"], m["gone"]) for m in group["members"]}
    assert flags == {"a": (False, False), "b": (False, False), "g": (False, True), "cellar": (True, False)}


@pytest.mark.asyncio
async def test_tag_is_on_this_one_clears_the_others_and_undo_puts_the_numbers_back(tmp_path: Path) -> None:
    http, homebox = await _http(tmp_path)

    done = http.post("/cleanup/shared-asset-id", json={"assetId": "000-044", "carrierId": "a"})

    assert done.status_code == 200
    assert homebox.items["a"]["assetId"] == "000-044"
    assert {homebox.items["b"]["assetId"], homebox.items["g"]["assetId"], homebox.locations["cellar"]["assetId"]} == {
        "000-000"
    }
    cleared = done.json()["cleared"]
    assert sorted((c["id"], c["assetId"], c["isLocation"]) for c in cleared) == [
        ("b", 44, False),
        ("cellar", 44, True),
        ("g", 44, False),
    ]

    undone = http.post(
        "/cleanup/shared-asset-id/restore", json={"restore": [{"id": c["id"], "assetId": 44} for c in cleared]}
    )

    assert undone.status_code == 200
    assert _asset_ids(homebox) == {"a": "000-044", "b": "000-044", "g": "000-044", "cellar": "000-044"}


@pytest.mark.asyncio
async def test_on_none_of_them_clears_every_holder(tmp_path: Path) -> None:
    http, homebox = await _http(tmp_path)

    done = http.post("/cleanup/shared-asset-id", json={"assetId": "000-044", "carrierId": None})

    assert len(done.json()["cleared"]) == 4
    assert all(v == "000-000" for v in _asset_ids(homebox).values())


@pytest.mark.asyncio
async def test_a_carrier_that_does_not_hold_the_number_is_refused_and_nothing_is_written(tmp_path: Path) -> None:
    http, homebox = await _http(tmp_path)

    refused = http.post("/cleanup/shared-asset-id", json={"assetId": "000-044", "carrierId": "solo"})

    assert refused.status_code == 409
    assert homebox.written == []


@pytest.mark.asyncio
async def test_an_automatic_or_unshared_number_is_refused(tmp_path: Path) -> None:
    http, homebox = await _http(tmp_path)

    assert http.post("/cleanup/shared-asset-id", json={"assetId": "1000-005", "carrierId": None}).status_code == 422
    assert http.post("/cleanup/shared-asset-id", json={"assetId": "000-045", "carrierId": None}).status_code == 409
    assert homebox.written == []


@pytest.mark.asyncio
async def test_restore_refuses_when_the_entity_has_a_number_again(tmp_path: Path) -> None:
    http, homebox = await _http(tmp_path)
    cleared = http.post("/cleanup/shared-asset-id", json={"assetId": "000-044", "carrierId": "a"}).json()["cleared"]
    homebox.items["b"]["assetId"] = "000-099"

    undone = http.post(
        "/cleanup/shared-asset-id/restore", json={"restore": [{"id": c["id"], "assetId": 44} for c in cleared]}
    )

    assert undone.status_code == 409


@pytest.mark.asyncio
async def test_the_item_knows_its_shared_asset_id(tmp_path: Path) -> None:
    http, _ = await _http(tmp_path)

    body = http.get("/items/a/problems").json()

    assert "shared_asset_id" in body["problems"]
    assert body["sharedAssetId"] == {"assetId": "000-044", "count": 4}
    http.post("/cleanup/dismissals", json={"dismissals": [{"kind": "shared_asset_id", "subject": ["000-044"]}]})
    body = http.get("/items/a/problems").json()
    assert "shared_asset_id" not in body["problems"] and "shared_asset_id" in body["dismissed"]


@pytest.mark.asyncio
async def test_the_locations_asset_ids_are_read_from_homebox() -> None:
    from server.services.location_asset_ids import read_location_asset_ids

    assert await read_location_asset_ids(cast("HomeboxClient", _homebox()), "token") == {"cellar": "000-044"}
