"""Messy locations (spec #45, ticket #162): sibling sets with near-identical names and empty
locations, as the problems service's ``location`` groups, against ``FakeHomebox``."""

from __future__ import annotations

from pathlib import Path

import pytest
from search_fakes import FakeHomebox

from homebox_companion.search import SearchIndex
from server.services.catch_all import CatchAllLocations
from server.services.cleanup import Cleanup
from server.services.dismissals import Dismissals, dismissal


def _homebox() -> FakeHomebox:
    """Two Garages-ish Rooms, Box 3 under two shelves, an empty Attic, an empty catch-all, a Cellar
    holding only a gone item."""
    h = FakeHomebox()
    h.add_location("garage", "Garage")
    h.add_location("garage2", "Garage ")  # equal key to Garage
    h.add_location("kitchen", "Kitchen")
    h.add_location("shelf-a", "Top shelf", parent="kitchen")
    h.add_location("shelf-b", "Wall hooks", parent="kitchen")
    h.add_location("box-a", "Box 3", parent="shelf-a")
    h.add_location("box-b", "Box 3", parent="shelf-b")  # same name, different parents: not a set
    h.add_location("attic", "Attic")
    h.add_location("misc", "Misc")  # empty but flagged catch-all
    h.add_location("cellar", "Cellar")
    h.add_item("drill", "Bosch drill", parent="garage", image_id="att", assetId="000-123")
    h.add_item("pan", "Pan", parent="garage2", image_id="att", assetId="000-124")
    h.add_item("jar", "Jar", parent="box-a", image_id="att", assetId="000-125")
    h.add_item("jar2", "Jar two", parent="box-b", image_id="att", assetId="000-126")
    h.add_item("old", "Old thing", parent="cellar", archived=True)
    h.add_item("lamp", "Lamp", parent="kitchen", image_id="att", assetId="000-127")
    return h


async def _cleanup(tmp_path: Path, homebox: FakeHomebox | None = None) -> tuple[Cleanup, SearchIndex]:
    index = SearchIndex("group-1")
    await index.refresh(homebox or _homebox(), "token")
    catch_all = CatchAllLocations(tmp_path / "catch-all.json")
    await catch_all.set_flag("group-1", "misc", True)
    return Cleanup(Dismissals(tmp_path / "dismissals.json"), catch_all), index


async def _shape(cleanup: Cleanup, index: SearchIndex, **kw) -> list[tuple[str, tuple[str, ...], tuple[str, ...]]]:
    return [(g.id, tuple(p.id for p in g.places), g.reasons) for g in await cleanup.groups(index, "location", **kw)]


@pytest.mark.asyncio
async def test_sibling_near_duplicates_form_a_set_and_empty_locations_are_flagged(tmp_path: Path) -> None:
    cleanup, index = await _cleanup(tmp_path)

    assert await _shape(cleanup, index) == [
        ("attic", ("attic",), ("empty",)),
        ("garage", ("garage", "garage2"), ("name",)),
    ]
    assert (await cleanup.overview(index)).counts["location"] == 2


@pytest.mark.asyncio
async def test_a_location_with_only_gone_items_or_a_sub_location_is_not_empty(tmp_path: Path) -> None:
    cleanup, index = await _cleanup(tmp_path)
    ids = {g.id for g in await cleanup.groups(index, "location")}
    assert not ids & {"cellar", "kitchen", "shelf-a", "misc"}  # gone item, sub-locations, catch-all


@pytest.mark.asyncio
async def test_members_carry_their_place_for_the_list(tmp_path: Path) -> None:
    homebox = _homebox()
    homebox.add_location("tray", "Trays", parent="shelf-a")
    homebox.add_location("tray2", "Tray", parent="shelf-a")
    homebox.add_item("pin", "Pin", parent="tray", image_id="att", assetId="000-130")
    homebox.add_item("pin2", "Pin2", parent="tray2", image_id="att", assetId="000-131")
    cleanup, index = await _cleanup(tmp_path, homebox)

    group = next(g for g in await cleanup.groups(index, "location") if g.id == "tray")

    assert [(p.id, p.name, p.path, p.item_count) for p in group.places] == [
        ("tray2", "Tray", ("Kitchen", "Top shelf", "Tray"), 1),
        ("tray", "Trays", ("Kitchen", "Top shelf", "Trays"), 1),
    ]


@pytest.mark.asyncio
async def test_scope_keeps_what_is_inside_the_location(tmp_path: Path) -> None:
    homebox = _homebox()
    homebox.add_location("empty-shelf", "Empty shelf", parent="kitchen")
    cleanup, index = await _cleanup(tmp_path, homebox)

    assert [s[0] for s in await _shape(cleanup, index, scope="kitchen")] == ["empty-shelf"]
    assert (await cleanup.overview(index, scope="kitchen")).counts["location"] == 1
    assert [s[0] for s in await _shape(cleanup, index, scope="attic")] == ["attic"]


@pytest.mark.asyncio
async def test_dismissing_a_pair_splits_the_set_and_dismissing_an_empty_one_hides_it(tmp_path: Path) -> None:
    cleanup, index = await _cleanup(tmp_path)

    await cleanup.dismiss(
        index, [dismissal("messy_location", "garage2", "garage"), dismissal("empty_location", "attic")]
    )

    assert await _shape(cleanup, index) == []
    assert (await cleanup.overview(index)).dismissed == 2

    await cleanup.restore(index, [dismissal("empty_location", "attic")])
    assert [s[0] for s in await _shape(cleanup, index)] == ["attic"]


@pytest.mark.asyncio
async def test_a_deleted_location_leaves_the_list_after_a_refresh(tmp_path: Path) -> None:
    homebox = _homebox()
    cleanup, index = await _cleanup(tmp_path, homebox)
    await homebox.delete_location("token", "attic")
    await index.refresh(homebox, "token")

    assert [s[0] for s in await _shape(cleanup, index)] == ["garage"]
