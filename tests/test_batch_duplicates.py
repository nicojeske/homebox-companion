"""Batch duplicate candidates (spec #46, ticket #176): the in-list matches of onboarding cards."""

from __future__ import annotations

from homebox_companion.search.duplicates import Draft, in_list_matches


def _drafts(*rows: tuple[str, str, str, str]) -> list[tuple[str, Draft]]:
    return [(card_id, Draft(name=name, serial=serial, barcode=barcode)) for card_id, name, serial, barcode in rows]


def test_a_match_is_reported_once_on_the_later_card() -> None:
    cards = _drafts(("a", "Bosch Drill", "", ""), ("b", "Hammer", "", ""), ("c", "drill bosch", "", ""))

    found = in_list_matches(cards)

    assert found == {"c": [("a", ("name",))]}


def test_serial_barcode_and_name_reasons_combine_in_order() -> None:
    cards = _drafts(("a", "Drill", "AB-12 34", "4006381333931"), ("b", "Drill", "ab1234", "4006381333931"))

    assert in_list_matches(cards) == {"b": [("a", ("barcode", "serial", "name"))]}


def test_blank_serials_and_barcodes_never_match() -> None:
    cards = _drafts(("a", "Hammer", "", ""), ("b", "Saw", "", ""))

    assert in_list_matches(cards) == {}


def test_a_card_matching_several_earlier_cards_lists_each_in_list_order() -> None:
    cards = _drafts(("a", "USB-C Kabel", "", ""), ("b", "USB-C Kabel", "", ""), ("c", "USB-C Kabel", "", ""))

    assert in_list_matches(cards) == {"b": [("a", ("name",))], "c": [("a", ("name",)), ("b", ("name",))]}


def test_near_misses_with_an_extra_word_do_not_match() -> None:
    cards = _drafts(("a", "Bosch drill", "", ""), ("b", "Bosch drill bits", "", ""))

    assert in_list_matches(cards) == {}
