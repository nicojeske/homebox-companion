"""Messy tags in the problems service (spec #45, ticket #160): sets of Tags the near-duplicate rule
links, and Unused tags. Against ``FakeHomebox``."""

from __future__ import annotations

from pathlib import Path

import pytest
from search_fakes import FakeHomebox

from homebox_companion.search import SearchIndex
from server.services.catch_all import CatchAllLocations
from server.services.cleanup import Cleanup
from server.services.dismissals import Dismissals, dismissal


async def _cleanup(tmp_path: Path, homebox: FakeHomebox):
    index = SearchIndex("group-1")
    await index.refresh(homebox, "token")
    return Cleanup(Dismissals(tmp_path / "d.json"), CatchAllLocations(tmp_path / "c.json")), index


def _homebox() -> FakeHomebox:
    h = FakeHomebox()
    for tag_id, name in [("t1", "Cabels"), ("t2", "Cables"), ("t3", "Garden"), ("t4", "Orphan"), ("t5", "Cable")]:
        h.add_tag(tag_id, name)
    h.add_item("a", "A", tags=("t1", "t3"))
    h.add_item("b", "B", tags=("t2",))
    h.add_item("c", "C", tags=("t2", "t5"))
    h.add_item("gone", "Gone one", tags=("t3",), archived=True)
    return h


async def _sets(cleanup: Cleanup, index: SearchIndex) -> list[tuple[list[tuple[str, int]], tuple[str, ...]]]:
    return [([(m.name, m.item_count) for m in g.members], g.reasons) for g in await cleanup.groups(index, "messy_tag")]


@pytest.mark.asyncio
async def test_near_names_form_a_set_with_counts_and_an_unused_tag_stands_alone(tmp_path: Path) -> None:
    cleanup, index = await _cleanup(tmp_path, _homebox())

    assert await _sets(cleanup, index) == [
        ([("Cabels", 1), ("Cable", 1), ("Cables", 2)], ("name",)),
        ([("Orphan", 0)], ("unused",)),
    ]
    assert (await cleanup.overview(index)).counts["messy_tag"] == 2


@pytest.mark.asyncio
async def test_gone_items_count_as_carrying(tmp_path: Path) -> None:
    h = FakeHomebox()
    h.add_tag("t1", "Spare")
    h.add_item("g", "G", tags=("t1",), archived=True)
    cleanup, index = await _cleanup(tmp_path, h)

    assert await _sets(cleanup, index) == []


@pytest.mark.asyncio
async def test_equal_keys_link_into_a_set(tmp_path: Path) -> None:
    h = FakeHomebox()
    h.add_tag("t1", "Power tools")
    h.add_tag("t2", "power-tools")
    h.add_item("a", "A", tags=("t1", "t2"))
    cleanup, index = await _cleanup(tmp_path, h)

    assert [[n for n, _ in members] for members, _ in await _sets(cleanup, index)] == [["Power tools", "power-tools"]]


@pytest.mark.asyncio
async def test_dismissed_pairs_split_a_set_and_an_unused_dismissal_hides_it(tmp_path: Path) -> None:
    cleanup, index = await _cleanup(tmp_path, _homebox())

    await cleanup.dismiss(
        index,
        [dismissal("messy_tag", "t1", "t2"), dismissal("messy_tag", "t1", "t5"), dismissal("unused_tag", "t4")],
    )

    assert await _sets(cleanup, index) == [([("Cable", 1), ("Cables", 2)], ("name",))]


@pytest.mark.asyncio
async def test_hidden_under_a_location_scope(tmp_path: Path) -> None:
    h = _homebox()
    h.add_location("garage", "Garage")
    cleanup, index = await _cleanup(tmp_path, h)

    assert await cleanup.groups(index, "messy_tag", scope="garage") == []
    assert (await cleanup.overview(index, "garage")).counts["messy_tag"] == 0


@pytest.mark.asyncio
async def test_a_deleted_tag_is_not_counted_on_items_that_still_name_it(tmp_path: Path) -> None:
    h = _homebox()
    cleanup, index = await _cleanup(tmp_path, h)
    h.write_listener = lambda token, write: index.apply(h, token, write)

    await h.delete_tag("token", "t1")

    assert index.items["a"].tag_ids == ("t3",)
    assert [m.name for g in await cleanup.groups(index, "messy_tag") for m in g.members] == [
        "Cable",
        "Cables",
        "Orphan",
    ]
