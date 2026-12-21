"""Likely duplicate candidates for a Quick-add draft (spec #42, ticket #107), from an index built
from ``FakeHomebox`` (tests/search_fakes.py)."""

from __future__ import annotations

import pytest
from search_fakes import FakeHomebox

from homebox_companion.search import SearchIndex
from homebox_companion.search.duplicates import Draft, likely_duplicates, name_similarity


async def _index(homebox: FakeHomebox) -> SearchIndex:
    index = SearchIndex("group-1")
    await index.refresh(homebox, "token")
    return index


def _found(index: SearchIndex, draft: Draft, **kwargs: float) -> list[tuple[str, tuple[str, ...]]]:
    return [(c.item.id, c.reasons) for c in likely_duplicates(index, draft, **kwargs)]


@pytest.mark.asyncio
async def test_the_same_barcode_finds_the_item_even_when_it_is_gone() -> None:
    homebox = FakeHomebox()
    homebox.add_item("old", "Kettle", archived=True, fields={"Barcode": "4006381333931"})
    homebox.add_item("other", "Toaster", fields={"Barcode": "4006381333948"})

    index = await _index(homebox)

    assert _found(index, Draft(name="Wasserkocher", barcode="4006381333931")) == [("old", ("barcode",))]


@pytest.mark.asyncio
async def test_a_serial_matches_without_case_spaces_or_dashes() -> None:
    homebox = FakeHomebox()
    homebox.add_item("drill", "Akkuschrauber", serialNumber="AB-12 34x")
    homebox.add_item("saw", "Saw", serialNumber="AB-12 345")
    homebox.add_item("blank", "Hammer", serialNumber="")

    index = await _index(homebox)

    assert _found(index, Draft(name="Thing", serial=" ab1234-X ")) == [("drill", ("serial",))]
    assert _found(index, Draft(name="Thing", serial=" - ")) == [], "a serial of only dashes matches nothing"


def _workshop() -> FakeHomebox:
    homebox = FakeHomebox()
    homebox.add_item("same", "Bosch Drill")
    homebox.add_item("typo", "Bosch Drll")
    homebox.add_item("reordered", "drill, Bosch")
    homebox.add_item("bits", "Bosch drill bits")
    homebox.add_item("makita", "Makita drill")
    homebox.add_item("case", "Case", description="Holds the Bosch drill")
    return homebox


@pytest.mark.asyncio
async def test_a_very_similar_name_is_a_candidate_and_a_longer_name_is_not() -> None:
    index = await _index(_workshop())

    found = dict(_found(index, Draft(name="Bosch drill")))

    assert found == {"same": ("name",), "typo": ("name",), "reordered": ("name",)}


@pytest.mark.asyncio
async def test_the_name_threshold_is_the_callers() -> None:
    homebox = FakeHomebox()
    homebox.add_item("typo", "Bosch Drll")
    homebox.add_item("bits", "Bosch drill bits")
    index = await _index(homebox)

    assert dict(_found(index, Draft(name="Bosch drill"), threshold=80)) == {"typo": ("name",), "bits": ("name",)}
    assert _found(index, Draft(name="Bosch drill"), threshold=100) == []


def test_name_similarity_ignores_case_accents_punctuation_and_word_order() -> None:
    assert name_similarity("Bosch drill", "BOSCH  Drill") == 100
    assert name_similarity("Säge, groß", "gross sage") == 100
    assert name_similarity("USB-C Kabel", "Kabel USB C") == 100
    assert name_similarity("Bosch drill", "Bosch drill bits") == pytest.approx(81.5, abs=0.1)
    assert name_similarity("", "Bosch drill") == 0


@pytest.mark.asyncio
async def test_an_item_matching_for_several_reasons_comes_once_and_at_most_three_come_back() -> None:
    homebox = FakeHomebox()
    homebox.add_item("gone-twin", "Bosch Drill", archived=True)
    homebox.add_item("twin", "bosch drill")
    homebox.add_item("serial-only", "Akkuschrauber", serialNumber="SN-1")
    homebox.add_item("typo", "Bosch Drll")
    homebox.add_item("all", "Bosch drill", serialNumber="sn 1", fields={"Barcode": "4006381333931"})

    index = await _index(homebox)

    assert _found(index, Draft(name="Bosch drill", serial="SN1", barcode="4006381333931")) == [
        ("all", ("barcode", "serial", "name")),
        ("serial-only", ("serial",)),
        ("twin", ("name",)),
    ]
    by_name = [c.item.id for c in likely_duplicates(index, Draft(name="Bosch drill"))]
    assert sorted(by_name[:2]) == ["all", "twin"], "equally similar: not gone first"
    assert by_name[2] == "gone-twin", "a gone item comes too, after the ones that aren't"


@pytest.mark.asyncio
async def test_nothing_found_is_an_empty_list() -> None:
    index = await _index(_workshop())

    assert likely_duplicates(index, Draft()) == []
    assert likely_duplicates(index, Draft(name="Rasenmäher", serial="X1", barcode="4006381333931")) == []
