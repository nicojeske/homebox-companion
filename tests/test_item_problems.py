"""The item problems check (spec #42, ticket #106): No photo, Not tagged, Vague name, against an
index built from ``FakeHomebox`` (tests/search_fakes.py)."""

from __future__ import annotations

from typing import Any

import pytest
from search_fakes import FakeHomebox

from homebox_companion.search import SearchIndex
from server.services.item_problems import catch_all_place, item_problems


async def _index(homebox: FakeHomebox) -> SearchIndex:
    index = SearchIndex("group-1")
    await index.refresh(homebox, "token")
    return index


def _problems(index: SearchIndex, item_id: str) -> list[str]:
    return list(item_problems(index, index.items[item_id]))


def _fine(homebox: FakeHomebox, item_id: str = "drill", name: str = "Bosch drill 18V", **extra: Any) -> None:
    """An item with a photo and a tag in range, so only what a test changes can fire."""
    homebox.add_item(item_id, name, parent="loc", image_id="att-1", assetId="000-123", **extra)


def _homebox() -> FakeHomebox:
    homebox = FakeHomebox()
    homebox.add_location("loc", "Garage")
    return homebox


@pytest.mark.asyncio
async def test_a_photographed_tagged_well_named_item_has_no_problems() -> None:
    homebox = _homebox()
    _fine(homebox)
    assert _problems(await _index(homebox), "drill") == []


@pytest.mark.asyncio
async def test_no_photo_when_the_item_has_no_image_attachment() -> None:
    homebox = _homebox()
    homebox.add_item("drill", "Bosch drill 18V", parent="loc", assetId="000-123")
    assert _problems(await _index(homebox), "drill") == ["no_photo"]


@pytest.mark.parametrize("asset_id", ["", "000-000", "999-000", "1000-005"])
@pytest.mark.asyncio
async def test_not_tagged_when_the_asset_id_is_automatic_or_999_000_and_up(asset_id: str) -> None:
    homebox = _homebox()
    homebox.add_item("drill", "Bosch drill 18V", parent="loc", image_id="att-1", assetId=asset_id)
    assert _problems(await _index(homebox), "drill") == ["not_tagged"]


@pytest.mark.parametrize("asset_id", ["000-001", "001-312", "998-999"])
@pytest.mark.asyncio
async def test_tagged_when_the_asset_id_is_in_the_tag_range(asset_id: str) -> None:
    homebox = _homebox()
    homebox.add_item("drill", "Bosch drill 18V", parent="loc", image_id="att-1", assetId=asset_id)
    assert _problems(await _index(homebox), "drill") == []


@pytest.mark.parametrize(
    "name",
    ["Kabel", "Cable", "Item 3", "Neu 2", "Drill", "Box", "Karton", "Thing", "Ding", "Kabel Box", "  cable  "],
)
@pytest.mark.asyncio
async def test_vague_name_for_generic_numbered_and_one_word_names(name: str) -> None:
    homebox = _homebox()
    _fine(homebox, name=name)
    assert _problems(await _index(homebox), "drill") == ["vague_name"]


@pytest.mark.parametrize("name", ["Bosch drill 18V", "USB-C Kabel 2m", "Kabel Trommel", "Item Bosch"])
@pytest.mark.asyncio
async def test_a_descriptive_unique_name_is_not_vague(name: str) -> None:
    homebox = _homebox()
    _fine(homebox, name=name)
    assert _problems(await _index(homebox), "drill") == []


@pytest.mark.asyncio
async def test_vague_name_when_another_item_that_is_not_gone_shares_it() -> None:
    homebox = _homebox()
    _fine(homebox, "a", "Bosch drill 18V")
    _fine(homebox, "b", "bosch  Drill 18v")
    index = await _index(homebox)
    assert _problems(index, "a") == ["vague_name"]
    assert _problems(index, "b") == ["vague_name"]


@pytest.mark.asyncio
async def test_a_name_shared_only_with_a_gone_item_is_not_vague() -> None:
    homebox = _homebox()
    _fine(homebox, "a", "Bosch drill 18V")
    _fine(homebox, "b", "Bosch drill 18V", archived=True)
    assert _problems(await _index(homebox), "a") == []


@pytest.mark.asyncio
async def test_a_gone_item_has_no_problems() -> None:
    homebox = _homebox()
    homebox.add_item("old", "Kabel", parent="loc", archived=True)
    assert _problems(await _index(homebox), "old") == []


@pytest.mark.asyncio
async def test_several_problems_come_in_a_fixed_order() -> None:
    homebox = _homebox()
    homebox.add_item("x", "Item 3", parent="loc")
    assert _problems(await _index(homebox), "x") == ["no_photo", "not_tagged", "vague_name"]


@pytest.mark.asyncio
async def test_catch_all_when_the_item_is_in_a_flagged_location_or_anywhere_below_it() -> None:
    homebox = _homebox()
    homebox.add_location("shelf", "Top shelf", parent="loc")
    homebox.add_item("direct", "Bosch drill 18V", parent="loc", image_id="a", assetId="000-123")
    homebox.add_item("below", "Makita saw 18V", parent="shelf", image_id="b", assetId="000-124")
    index = await _index(homebox)

    assert list(item_problems(index, index.items["direct"], {"loc"})) == ["catch_all"]
    assert list(item_problems(index, index.items["below"], {"loc"})) == ["catch_all"]
    assert list(item_problems(index, index.items["below"], {"shelf"})) == ["catch_all"]
    assert list(item_problems(index, index.items["direct"], {"shelf"})) == []
    assert list(item_problems(index, index.items["direct"])) == []


@pytest.mark.asyncio
async def test_a_gone_item_in_a_catch_all_location_has_no_problems() -> None:
    homebox = _homebox()
    homebox.add_item("old", "Bosch drill 18V", parent="loc", archived=True)
    index = await _index(homebox)

    assert list(item_problems(index, index.items["old"], {"loc"})) == []


@pytest.mark.asyncio
async def test_catch_all_place_names_the_nearest_flagged_location() -> None:
    homebox = _homebox()
    homebox.add_location("shelf", "Top shelf", parent="loc")
    _fine(homebox)
    homebox.add_item("deep", "Makita saw 18V", parent="shelf", image_id="b", assetId="000-124")
    index = await _index(homebox)

    place = catch_all_place(index, index.items["deep"], {"loc", "shelf"})
    assert place is not None
    assert (place.id, place.name) == ("shelf", "Top shelf")
    assert catch_all_place(index, index.items["deep"], set()) is None


@pytest.mark.parametrize(
    ("name", "shared_with", "reason", "kind"),
    [
        ("Item 3", 0, "placeholder", "placeholder"),
        ("Neu", 5, "placeholder", "placeholder"),  # a placeholder beats sharing
        ("Kabel", 0, "generic word", "generic_word"),
        ("Box Karton 2", 0, "generic word", "generic_word"),
        ("Bosch drill 18V", 3, "shared with 3 items", "shared"),
        ("Bosch drill 18V", 1, "shared with 1 item", "shared"),
        ("Bosch", 0, "one word", "one_word"),
        ("Bosch", 2, "shared with 2 items", "shared"),  # sharing beats one word
        ("3", 0, "one word", "one_word"),
        ("Bosch drill 18V", 0, None, None),
    ],
)
def test_a_vague_name_gets_one_reason_by_precedence(name: str, shared_with: int, reason: str | None, kind: str) -> None:
    from server.services.item_problems import vague_reason

    found = vague_reason(name, shared_with)
    if reason is None:
        assert found is None
    else:
        assert found is not None
        assert (found.text, found.kind) == (reason, kind)
