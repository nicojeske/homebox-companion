"""The problems service (spec #45, ticket #147): item Data-quality problems of a group's index,
dismissals applied, against ``FakeHomebox`` (tests/search_fakes.py)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
from search_fakes import FakeHomebox

from homebox_companion.search import SearchIndex
from server.services.catch_all import CatchAllLocations
from server.services.cleanup import NO_ROOM, Cleanup
from server.services.dismissals import Dismissals, dismissal

GOOD: dict[str, Any] = {"image_id": "att", "assetId": "000-123"}
"""A photo and a tag number in range: only what a test changes can fire."""


def _homebox() -> FakeHomebox:
    """Garage > Shelf; Basement (a Catch-all location) > Crate; a top-level item with no location."""
    h = FakeHomebox()
    h.add_location("garage", "Garage")
    h.add_location("shelf", "Shelf", parent="garage")
    h.add_location("misc", "Misc")
    h.add_location("crate", "Crate", parent="misc")
    h.add_item("drill", "Bosch drill 18V", parent="shelf", **GOOD)
    h.add_item("kabel", "Kabel", parent="garage", assetId="")  # no photo, not tagged, generic word
    h.add_item("lent", "Hedge trimmer", parent="garage", image_id=None, assetId="000-124", fields={"Lent to": "Anna"})
    h.add_item("gone", "Kabel", parent="garage", archived=True)  # gone: never flagged, never counted as a name
    h.add_item("twin1", "Soldering iron", parent="shelf", **GOOD)
    h.add_item("twin2", "soldering  IRON", parent="garage", **GOOD)
    h.add_item("stray", "Cordless saw 12V", parent="misc", **GOOD)  # directly in the catch-all
    h.add_item("box", "Storage box lid", parent="crate", **GOOD)  # below it
    h.add_item("inbox", "Spare fuse set", parent="box", **GOOD)  # in a container item below it
    return h


async def _cleanup(tmp_path: Path, homebox: FakeHomebox | None = None):
    index = SearchIndex("group-1")
    await index.refresh(homebox or _homebox(), "token")
    catch_all = CatchAllLocations(tmp_path / "catch-all.json")
    await catch_all.set_flag("group-1", "misc", True)
    store = Dismissals(tmp_path / "dismissals.json")
    return Cleanup(store, catch_all), index, store


async def _ids(cleanup: Cleanup, index: SearchIndex, kind: str, **scope) -> list[str]:
    return sorted(row.item_id for row in await cleanup.rows(index, kind, **scope))


@pytest.mark.asyncio
async def test_counts_and_rows_for_the_four_item_kinds(tmp_path: Path) -> None:
    cleanup, index, _ = await _cleanup(tmp_path)

    overview = await cleanup.overview(index)

    assert overview.counts == {
        "no_photo": 2,
        "not_tagged": 1,
        "vague_name": 3,
        "catch_all": 3,
        "duplicate": 1,
        "shared_asset_id": 1,
        "location": 0,
        "messy_tag": 0,
    }
    assert await _ids(cleanup, index, "no_photo") == ["kabel", "lent"]
    assert await _ids(cleanup, index, "not_tagged") == ["kabel"]
    assert await _ids(cleanup, index, "vague_name") == ["kabel", "twin1", "twin2"]
    assert await _ids(cleanup, index, "catch_all") == ["box", "inbox", "stray"]
    assert overview.dismissed == 0
    assert overview.building is False


@pytest.mark.asyncio
async def test_a_lent_item_is_flagged_and_a_gone_item_never_is(tmp_path: Path) -> None:
    cleanup, index, _ = await _cleanup(tmp_path)
    flagged = {
        row.item_id
        for kind in ("no_photo", "not_tagged", "vague_name", "catch_all")
        for row in await cleanup.rows(index, kind)
    }
    assert "lent" in flagged
    assert "gone" not in flagged


@pytest.mark.asyncio
async def test_a_row_carries_what_the_list_shows(tmp_path: Path) -> None:
    cleanup, index, _ = await _cleanup(tmp_path)

    [kabel] = [r for r in await cleanup.rows(index, "vague_name") if r.item_id == "kabel"]
    assert (kabel.name, kabel.image_id, kabel.asset_id) == ("Kabel", None, "")
    assert kabel.path == ("Garage",)
    assert (kabel.room_id, kabel.room_name) == ("garage", "Garage")  # an item directly in a Room sits under that Room
    assert (kabel.reason, kabel.reason_kind) == ("generic word", "generic_word")

    twin = next(r for r in await cleanup.rows(index, "vague_name") if r.item_id == "twin1")
    assert (twin.reason, twin.reason_kind, twin.room_name) == ("shared with 1 item", "shared", "Garage")
    assert twin.path == ("Garage", "Shelf")

    [inbox] = [r for r in await cleanup.rows(index, "catch_all") if r.item_id == "inbox"]
    assert inbox.path == ("Misc", "Crate", "Storage box lid")
    assert (inbox.room_id, inbox.reason) == ("misc", None)


@pytest.mark.asyncio
async def test_counts_per_room_and_rows_of_one_room(tmp_path: Path) -> None:
    homebox = _homebox()
    homebox.add_item("orphan", "Loose screw M4", assetId="000-123")  # no location at all
    cleanup, index, _ = await _cleanup(tmp_path, homebox)

    rooms = (await cleanup.overview(index)).rooms["no_photo"]

    assert [(r.id, r.name, r.count) for r in rooms] == [("garage", "Garage", 2), (NO_ROOM, "No room", 1)]
    assert await _ids(cleanup, index, "no_photo", room="garage") == ["kabel", "lent"]
    assert await _ids(cleanup, index, "no_photo", room=NO_ROOM) == ["orphan"]


@pytest.mark.asyncio
async def test_in_scopes_counts_and_rows_to_a_location_and_everything_under_it(tmp_path: Path) -> None:
    cleanup, index, _ = await _cleanup(tmp_path)

    assert (await cleanup.overview(index, scope="shelf")).counts == {
        "no_photo": 0,
        "not_tagged": 0,
        "vague_name": 1,
        "catch_all": 0,
        "duplicate": 1,
        "shared_asset_id": 1,
        "location": 0,
        "messy_tag": 0,
    }
    assert await _ids(cleanup, index, "vague_name", scope="shelf") == ["twin1"]
    assert (await cleanup.overview(index, scope="misc")).counts[
        "catch_all"
    ] == 3  # nested: Crate and the container item
    assert await _ids(cleanup, index, "catch_all", scope="crate") == ["box", "inbox"]
    assert (await cleanup.overview(index, scope="garage")).counts["no_photo"] == 2


@pytest.mark.asyncio
async def test_dismissing_several_removes_them_and_restoring_brings_them_back(tmp_path: Path) -> None:
    cleanup, index, _ = await _cleanup(tmp_path)
    entries = [dismissal("no_photo", "kabel"), dismissal("no_photo", "lent"), dismissal("not_tagged", "kabel")]

    await cleanup.dismiss(index, entries)

    overview = await cleanup.overview(index)
    assert (overview.counts["no_photo"], overview.counts["not_tagged"], overview.dismissed) == (0, 0, 3)
    assert await _ids(cleanup, index, "no_photo") == []
    assert {d.key for d in await cleanup.dismissed(index)} == {e.key for e in entries}

    await cleanup.restore(index, entries)

    overview = await cleanup.overview(index)
    assert (overview.counts["no_photo"], overview.counts["not_tagged"], overview.dismissed) == (2, 1, 0)


@pytest.mark.asyncio
async def test_a_dismissal_does_not_leak_to_the_items_other_problems(tmp_path: Path) -> None:
    cleanup, index, _ = await _cleanup(tmp_path)
    await cleanup.dismiss(index, [dismissal("no_photo", "kabel")])
    assert await _ids(cleanup, index, "not_tagged") == ["kabel"]


@pytest.mark.asyncio
async def test_a_vague_name_dismissal_lasts_until_the_name_changes_to_another_vague_one(tmp_path: Path) -> None:
    homebox = _homebox()
    cleanup, index, _ = await _cleanup(tmp_path, homebox)
    await cleanup.dismiss(index, [dismissal("vague_name", "kabel")])  # the service notes the name it was for
    assert "kabel" not in await _ids(cleanup, index, "vague_name")

    # a case/spacing-only rename stays dismissed
    await index.apply(homebox, "token", _write(homebox, "kabel", name="  KABEL "))
    assert "kabel" not in await _ids(cleanup, index, "vague_name")

    # "Kabel" renamed to "Box" is flagged again
    await index.apply(homebox, "token", _write(homebox, "kabel", name="Box"))
    assert "kabel" in await _ids(cleanup, index, "vague_name")
    assert (await cleanup.overview(index)).dismissed == 0


def _write(homebox: FakeHomebox, item_id: str, **changes):
    from homebox_companion.homebox.client import HomeboxWrite

    homebox.edit(item_id, **changes)
    return HomeboxWrite("item", item_id)


@pytest.mark.asyncio
async def test_any_other_dismissal_stays_through_a_rename(tmp_path: Path) -> None:
    homebox = _homebox()
    cleanup, index, _ = await _cleanup(tmp_path, homebox)
    await cleanup.dismiss(index, [dismissal("no_photo", "kabel")])
    await index.apply(homebox, "token", _write(homebox, "kabel", name="Box"))
    assert "kabel" not in await _ids(cleanup, index, "no_photo")


@pytest.mark.asyncio
async def test_dismissals_of_items_that_no_longer_exist_are_pruned_on_read(tmp_path: Path) -> None:
    cleanup, index, store = await _cleanup(tmp_path)
    await cleanup.dismiss(index, [dismissal("no_photo", "kabel"), dismissal("no_photo", "vanished")])

    assert [d.subject for d in await cleanup.dismissed(index)] == [("kabel",)]
    assert [d.subject for d in await store.all("group-1")] == [("kabel",)]


@pytest.mark.asyncio
async def test_the_result_is_cached_until_the_index_or_the_dismissals_change(tmp_path: Path, monkeypatch) -> None:
    import server.services.cleanup as module

    homebox = _homebox()
    cleanup, index, _ = await _cleanup(tmp_path, homebox)
    built = 0
    original = module.item_findings

    def counting(*args, **kwargs):
        nonlocal built
        built += 1
        return original(*args, **kwargs)

    monkeypatch.setattr(module, "item_findings", counting)

    await cleanup.overview(index)
    first = built
    assert first > 0
    await cleanup.overview(index)
    await cleanup.rows(index, "no_photo")
    assert built == first  # served from the cache

    await cleanup.dismiss(index, [dismissal("no_photo", "kabel")])
    await cleanup.overview(index)
    assert built == 2 * first  # a dismissal change recomputes

    await index.apply(homebox, "token", _write(homebox, "kabel", name="Other thing"))
    await cleanup.overview(index)
    assert built == 3 * first  # so does an index change


@pytest.mark.asyncio
async def test_one_items_open_and_dismissed_problems(tmp_path: Path) -> None:
    cleanup, index, _ = await _cleanup(tmp_path)
    await cleanup.dismiss(index, [dismissal("no_photo", "kabel")])

    state = await cleanup.item(index, "kabel")

    assert [f.kind for f in state.open] == ["not_tagged", "vague_name"]
    assert state.dismissed == ["no_photo"]
    assert state.open[1].reason is not None and state.open[1].reason.kind == "generic_word"
    assert (await cleanup.item(index, "gone")).open == []
    assert await cleanup.item(index, "missing") is None


@pytest.mark.asyncio
async def test_the_locations_asset_ids_are_not_read_again_for_every_item_write(tmp_path: Path) -> None:
    """Item writes bump the index revision; the Shared asset ID read of the locations must not follow."""
    homebox = _homebox()
    cleanup, index, store = await _cleanup(tmp_path, homebox)
    reads = 0

    async def read() -> dict[str, str]:
        nonlocal reads
        reads += 1
        return {"garage": "000-777"}

    cleanup = Cleanup(store, cleanup._catch_all, read)

    await cleanup.overview(index)
    for _ in range(5):  # five item writes, each followed by a read of the lists
        _write(homebox, "drill", notes="n")
        await index.refresh(homebox, "token")
        await cleanup.overview(index)

    assert reads == 1

    homebox.add_location("attic", "Attic")  # the tree changed: read again
    await index.refresh(homebox, "token")
    await cleanup.overview(index)
    assert reads == 2

    from server.services import location_asset_ids

    location_asset_ids.forget()  # a location's own asset ID was written (Tag is on this one)
    await index.refresh(homebox, "token")
    await cleanup.overview(index)
    assert reads == 3
