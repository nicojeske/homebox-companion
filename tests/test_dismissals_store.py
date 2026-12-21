"""The Dismissal store (spec #45, ticket #147): kind + subject per Homebox group in the data directory."""

from __future__ import annotations

import asyncio
from pathlib import Path

import pytest

from server.services.dismissals import Dismissal, Dismissals, Existing, dismissal


def run(coro):
    return asyncio.run(coro)


def test_every_subject_shape_survives_a_restart(tmp_path: Path) -> None:
    file = tmp_path / "dismissals.json"
    store = Dismissals(file)
    shapes = [
        dismissal("no_photo", "item-1"),
        dismissal("duplicate", "item-9", "item-2"),
        dismissal("shared_asset_id", "001-044"),
        dismissal("messy_tag", "tag-b", "tag-a"),
        dismissal("unused_tag", "tag-1"),
        dismissal("messy_location", "loc-2", "loc-1"),
        dismissal("empty_location", "loc-3"),
        dismissal("vague_name", "item-1", note="kabel"),
    ]
    run(store.add("g", shapes))

    again = Dismissals(file)
    assert set(run(again.all("g"))) == set(shapes)
    assert run(again.all("other-group")) == []


def test_a_pair_is_stored_sorted_so_order_does_not_matter() -> None:
    assert dismissal("duplicate", "b", "a") == dismissal("duplicate", "a", "b")
    assert dismissal("duplicate", "b", "a").subject == ("a", "b")


@pytest.mark.parametrize(
    "args",
    [
        ("nonsense", "x"),
        ("no_photo", "a", "b"),  # one subject expected
        ("duplicate", "a"),  # a pair expected
        ("duplicate", "a", "a"),  # a pair of one
        ("no_photo", ""),
    ],
)
def test_a_malformed_dismissal_is_refused(args: tuple[str, ...]) -> None:
    with pytest.raises(ValueError):
        dismissal(*args)


def test_several_are_added_and_removed_in_one_call_and_each_change_bumps_the_version(tmp_path: Path) -> None:
    store = Dismissals(tmp_path / "d.json")
    a, b = dismissal("no_photo", "a"), dismissal("not_tagged", "a")
    v0 = store.version
    run(store.add("g", [a, b]))
    assert store.version > v0
    v1 = store.version
    run(store.add("g", [a]))  # nothing new
    assert store.version == v1
    run(store.remove("g", [a, b]))
    assert run(store.all("g")) == []
    assert store.version > v1


def test_a_vague_name_dismissal_is_replaced_by_a_newer_note(tmp_path: Path) -> None:
    store = Dismissals(tmp_path / "d.json")
    run(store.add("g", [dismissal("vague_name", "a", note="kabel")]))
    run(store.add("g", [dismissal("vague_name", "a", note="box")]))
    assert run(store.all("g")) == [Dismissal("vague_name", ("a",), "box")]


def test_subjects_that_no_longer_exist_are_pruned_on_read(tmp_path: Path) -> None:
    file = tmp_path / "d.json"
    store = Dismissals(file)
    run(
        store.add(
            "g",
            [
                dismissal("no_photo", "item-1"),
                dismissal("no_photo", "gone-item"),
                dismissal("duplicate", "item-1", "gone-item"),  # a pair with one member gone
                dismissal("messy_tag", "t1", "t2"),
                dismissal("unused_tag", "gone-tag"),
                dismissal("empty_location", "gone-loc"),
                dismissal("shared_asset_id", "001-044"),  # an asset ID has no entity to vanish
            ],
        )
    )
    existing = Existing(items={"item-1"}, tags={"t1", "t2"}, locations=set())

    kept = run(store.all("g", existing))

    assert set(kept) == {
        dismissal("no_photo", "item-1"),
        dismissal("messy_tag", "t1", "t2"),
        dismissal("shared_asset_id", "001-044"),
    }
    assert set(run(Dismissals(file).all("g"))) == set(kept)  # dropped for good
