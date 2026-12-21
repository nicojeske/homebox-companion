"""What the Search index knows per location (spec #43, ticket #122): ``place_facts(index)`` over an
index built from ``FakeHomebox``. Counts are of items (not quantities), gone items are left out of
nested counts, items inside container items count for the enclosing location."""

from __future__ import annotations

import pytest
from search_fakes import FakeHomebox

from homebox_companion.search import SearchIndex
from homebox_companion.search.places import PhotoRef, place_facts


def _homebox() -> FakeHomebox:
    h = FakeHomebox()
    h.add_location("garage", "Garage")
    h.add_location("shelf", "Shelf", parent="garage")
    h.add_location("top", "Top", parent="shelf")
    h.add_location("bottom", "Bottom", parent="shelf")
    h.add_location("attic", "Attic")
    h.add_item("i1", "Rope", parent="garage")
    h.add_item("i2", "Hose", parent="garage", image_id="p2", quantity=5)
    h.add_item("i3", "Paint", parent="shelf", image_id="p3")
    h.add_item("i4", "Drill", parent="top", image_id="p4", fields={"Lent to": "Jonas"})
    h.add_item("i5", "Old saw", parent="bottom", image_id="p5", archived=True)
    h.add_item("i6", "Toolbox", parent="top")
    h.add_item("i7", "Screws", parent="i6", image_id="p7")
    h.add_item("i8", "Glue", parent="shelf", image_id="p8")
    return h


async def _facts() -> dict:
    index = SearchIndex("g")
    await index.refresh(_homebox(), "t")
    return place_facts(index)


@pytest.mark.asyncio
async def test_counts_are_of_items_nested_without_gone_with_lent_and_direct() -> None:
    facts = await _facts()
    # (nested, lent, direct) by hand: Toolbox's Screws count for Top; the gone saw for nobody;
    # Hose has quantity 5 but is one item.
    assert (facts["garage"].nested_count, facts["garage"].lent_count, facts["garage"].direct_count) == (7, 1, 2)
    assert (facts["shelf"].nested_count, facts["shelf"].lent_count, facts["shelf"].direct_count) == (5, 1, 2)
    assert (facts["top"].nested_count, facts["top"].lent_count, facts["top"].direct_count) == (3, 1, 3)
    assert (facts["bottom"].nested_count, facts["bottom"].lent_count, facts["bottom"].direct_count) == (0, 0, 0)
    assert facts["attic"].nested_count == 0


@pytest.mark.asyncio
async def test_every_location_has_its_four_newest_photos_from_inside() -> None:
    facts = await _facts()
    # Newest first; the gone saw's photo is left out; Rope has no photo.
    assert facts["garage"].photos == (
        PhotoRef("i8", "p8"),
        PhotoRef("i7", "p7"),
        PhotoRef("i4", "p4"),
        PhotoRef("i3", "p3"),
    )
    assert facts["attic"].photos == ()
    assert facts["shelf"].photos == (
        PhotoRef("i8", "p8"),
        PhotoRef("i7", "p7"),
        PhotoRef("i4", "p4"),
        PhotoRef("i3", "p3"),
    )
    assert facts["top"].photos == (PhotoRef("i7", "p7"), PhotoRef("i4", "p4"))
    assert facts["bottom"].photos == ()  # its only photo is the gone saw's


@pytest.mark.asyncio
async def test_gone_items_are_counted_apart_for_every_location_above_them() -> None:
    facts = await _facts()
    assert (facts["garage"].gone_count, facts["shelf"].gone_count, facts["bottom"].gone_count) == (1, 1, 1)
    assert (facts["top"].gone_count, facts["attic"].gone_count) == (0, 0)


@pytest.mark.asyncio
async def test_every_location_has_its_parent_and_path() -> None:
    facts = await _facts()
    assert facts["top"].location.parent_id == "shelf"
    assert [loc.name for loc in facts["top"].path] == ["Garage", "Shelf", "Top"]
    assert set(facts) == {"garage", "shelf", "top", "bottom", "attic"}
