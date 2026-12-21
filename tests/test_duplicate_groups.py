"""Likely duplicate groups in the problems service (spec #45, ticket #156): linked items form
connected components; a dismissed pair is not a link. Against ``FakeHomebox``."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
from search_fakes import FakeHomebox

from homebox_companion.search import SearchIndex
from server.services.catch_all import CatchAllLocations
from server.services.cleanup import Cleanup
from server.services.dismissals import Dismissals, dismissal

GOOD: dict[str, Any] = {"image_id": "att", "assetId": "000-123"}


async def _cleanup(tmp_path: Path, homebox: FakeHomebox):
    index = SearchIndex("group-1")
    await index.refresh(homebox, "token")
    store = Dismissals(tmp_path / "dismissals.json")
    return Cleanup(store, CatchAllLocations(tmp_path / "catch-all.json")), index


def _kabel_homebox() -> FakeHomebox:
    h = FakeHomebox()
    h.add_location("garage", "Garage")
    h.add_location("attic", "Attic")
    for n in range(1, 6):
        h.add_item(f"k{n}", "USB-C Kabel", parent="garage", **GOOD)
    h.add_item("drill", "Bosch drill 18V", parent="attic", **GOOD)
    return h


async def _groups(cleanup: Cleanup, index: SearchIndex, **scope) -> list[list[str]]:
    return [sorted(m.item_id for m in g.members) for g in await cleanup.groups(index, "duplicate", **scope)]


@pytest.mark.asyncio
async def test_five_look_alikes_are_one_group_not_ten_pairs(tmp_path: Path) -> None:
    cleanup, index = await _cleanup(tmp_path, _kabel_homebox())

    assert await _groups(cleanup, index) == [["k1", "k2", "k3", "k4", "k5"]]
    assert (await cleanup.overview(index)).counts["duplicate"] == 1
    group = (await cleanup.groups(index, "duplicate"))[0]
    assert group.reasons == ("name",)
    assert group.members[0].path == ("Garage",)


@pytest.mark.asyncio
async def test_barcode_and_serial_link_ignoring_case_spaces_and_dashes(tmp_path: Path) -> None:
    h = FakeHomebox()
    h.add_item("a", "Drill", fields={"Barcode": "4006381333931"}, **GOOD)
    h.add_item("b", "Schlagbohrmaschine", fields={"Barcode": "4006381333931"}, **GOOD)
    h.add_item("c", "Router", serialNumber="ab-12 34X", **GOOD)
    h.add_item("d", "Fräse", serialNumber="AB1234x", **GOOD)
    h.add_item("e", "Lamp", serialNumber="", **GOOD)
    h.add_item("f", "Lantern", serialNumber="", **GOOD)  # empty serials never link
    cleanup, index = await _cleanup(tmp_path, h)

    groups = sorted(await cleanup.groups(index, "duplicate"), key=lambda g: g.members[0].item_id)

    assert [sorted(m.item_id for m in g.members) for g in groups] == [["a", "b"], ["c", "d"]]
    assert [g.reasons for g in groups] == [("barcode",), ("serial",)]


@pytest.mark.asyncio
async def test_gone_items_are_not_members_and_lent_ones_are(tmp_path: Path) -> None:
    h = FakeHomebox()
    h.add_item("a", "USB-C Kabel", **GOOD)
    h.add_item("lent", "USB-C Kabel", fields={"Lent to": "Anna"}, **GOOD)
    h.add_item("gone", "USB-C Kabel", archived=True, **GOOD)
    cleanup, index = await _cleanup(tmp_path, h)

    assert await _groups(cleanup, index) == [["a", "lent"]]


@pytest.mark.asyncio
async def test_a_gone_twin_alone_makes_no_group(tmp_path: Path) -> None:
    h = FakeHomebox()
    h.add_item("a", "USB-C Kabel", **GOOD)
    h.add_item("gone", "USB-C Kabel", archived=True, **GOOD)
    cleanup, index = await _cleanup(tmp_path, h)

    assert await _groups(cleanup, index) == []


@pytest.mark.asyncio
async def test_dismissing_every_pair_clears_the_group(tmp_path: Path) -> None:
    cleanup, index = await _cleanup(tmp_path, _kabel_homebox())
    ids = ["k1", "k2", "k3", "k4", "k5"]

    await cleanup.dismiss(index, [dismissal("duplicate", a, b) for i, a in enumerate(ids) for b in ids[i + 1 :]])

    assert await _groups(cleanup, index) == []
    assert (await cleanup.overview(index)).dismissed == 10


@pytest.mark.asyncio
async def test_a_new_look_alike_links_only_through_pairs_not_yet_dismissed(tmp_path: Path) -> None:
    h = _kabel_homebox()
    cleanup, index = await _cleanup(tmp_path, h)
    ids = ["k1", "k2", "k3", "k4", "k5"]
    await cleanup.dismiss(index, [dismissal("duplicate", a, b) for i, a in enumerate(ids) for b in ids[i + 1 :]])
    h.add_item("k6", "USB-C Kabel", **GOOD)
    await index.refresh(h, "token")

    # k6 pairs with all five, none dismissed: one group of six (the old five are linked through it)
    assert await _groups(cleanup, index) == [["k1", "k2", "k3", "k4", "k5", "k6"]]


@pytest.mark.asyncio
async def test_dismissing_one_members_pairs_leaves_the_rest_a_group(tmp_path: Path) -> None:
    cleanup, index = await _cleanup(tmp_path, _kabel_homebox())

    await cleanup.dismiss(index, [dismissal("duplicate", "k1", other) for other in ("k2", "k3", "k4", "k5")])

    assert await _groups(cleanup, index) == [["k2", "k3", "k4", "k5"]]


@pytest.mark.asyncio
async def test_a_group_splits_when_the_pairs_between_its_halves_are_dismissed(tmp_path: Path) -> None:
    h = FakeHomebox()
    for n in (1, 2, 3, 4):
        h.add_item(f"k{n}", "USB-C Kabel", **GOOD)
    cleanup, index = await _cleanup(tmp_path, h)

    await cleanup.dismiss(index, [dismissal("duplicate", a, b) for a in ("k1", "k2") for b in ("k3", "k4")])

    assert sorted(await _groups(cleanup, index)) == [["k1", "k2"], ["k3", "k4"]]


@pytest.mark.asyncio
async def test_restoring_a_pair_links_it_again(tmp_path: Path) -> None:
    h = FakeHomebox()
    h.add_item("a", "USB-C Kabel", **GOOD)
    h.add_item("b", "USB-C Kabel", **GOOD)
    cleanup, index = await _cleanup(tmp_path, h)
    await cleanup.dismiss(index, [dismissal("duplicate", "a", "b")])
    assert await _groups(cleanup, index) == []

    await cleanup.restore(index, [dismissal("duplicate", "b", "a")])

    assert await _groups(cleanup, index) == [["a", "b"]]


@pytest.mark.asyncio
async def test_names_below_the_threshold_do_not_link(tmp_path: Path) -> None:
    h = FakeHomebox()
    h.add_item("a", "Bosch drill", **GOOD)
    h.add_item("b", "Bosch drill bits", **GOOD)  # token-sort 81.5: below 90
    cleanup, index = await _cleanup(tmp_path, h)

    assert await _groups(cleanup, index) == []


@pytest.mark.asyncio
async def test_scope_keeps_groups_with_a_member_inside(tmp_path: Path) -> None:
    h = FakeHomebox()
    h.add_location("garage", "Garage")
    h.add_location("attic", "Attic")
    h.add_item("a", "USB-C Kabel", parent="garage", **GOOD)
    h.add_item("b", "USB-C Kabel", parent="attic", **GOOD)
    h.add_item("c", "Router", parent="attic", **GOOD)
    cleanup, index = await _cleanup(tmp_path, h)

    assert await _groups(cleanup, index, scope="garage") == [["a", "b"]]
    assert await _groups(cleanup, index, scope="attic") == [["a", "b"]]
    assert (await cleanup.overview(index, "garage")).counts["duplicate"] == 1


@pytest.mark.asyncio
async def test_an_item_knows_its_group(tmp_path: Path) -> None:
    cleanup, index = await _cleanup(tmp_path, _kabel_homebox())

    state = await cleanup.item(index, "k3")
    assert state is not None
    assert sorted(state.duplicate_group) == ["k1", "k2", "k3", "k4", "k5"]
    other = await cleanup.item(index, "drill")
    assert other is not None and other.duplicate_group == ()
