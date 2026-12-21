"""The item state service's Gone side (spec #40): Gone, Not gone after all, Lend on a gone item."""

from __future__ import annotations

from datetime import date
from typing import Any

import pytest
from fastapi import HTTPException

from server.services.item_state import Gone, Lend, NotGone, Returned, Undo, read_item_state
from tests.test_item_state import LENT, TODAY, _Homebox, _run, _texts
from tests.test_items_update import FULL_ITEM

UNSOLD = {"soldDate": "", "soldTo": "", "soldPrice": 0, "soldNotes": ""}
GONE_FIELDS = ("Gone reason", "Gone date")


def _item(
    state: dict[str, str] | None = None, *, archived: bool = False, notes: str = "Original notes"
) -> dict[str, Any]:
    """FULL_ITEM (a Barcode, other text and number fields) with these state fields; never sold."""
    fields = [
        *FULL_ITEM["fields"],
        {"id": "f5", "type": "text", "name": "Barcode", "textValue": "4006381333931"},
    ]
    fields += [
        {"id": f"s{i}", "type": "text", "name": name, "textValue": value}
        for i, (name, value) in enumerate((state or {}).items())
    ]
    return {**FULL_ITEM, **UNSOLD, "fields": fields, "archived": archived, "notes": notes}


def _others(item: dict[str, Any]) -> list[dict[str, Any]]:
    return [f for f in item["fields"] if f["id"] in {"f1", "f2", "f3", "f4", "f5"}]


SOLD_GONE = {"Gone reason": "Sold", "Gone date": "2026-12-19"}


def test_sold_archives_and_fills_homebox_sold_fields() -> None:
    stub = _Homebox(_item())

    result = _run(stub, Gone("Sold", buyer=" Max ", price=40.0, note="eBay"))

    item = stub.item
    assert _texts(item)["Gone reason"] == "Sold"
    assert _texts(item)["Gone date"] == "2026-12-19"
    assert (item["archived"], item["soldDate"], item["soldTo"], item["soldPrice"], item["soldNotes"]) == (
        True,
        "2026-12-19",
        "Max",
        40.0,
        "eBay",
    )
    assert item["notes"] == "Original notes", "Sold writes no Notes line"
    assert _others(item) == _others(_item())
    assert result.message == "Gone: sold to Max"
    assert result.state.status == "gone"
    assert result.state.gone is not None
    assert (result.state.gone.reason, result.state.gone.date) == ("Sold", "2026-12-19")
    assert (result.state.gone.buyer, result.state.gone.price) == ("Max", 40.0)


def test_sold_takes_the_gone_date_given() -> None:
    stub = _Homebox(_item())

    _run(stub, Gone("Sold", gone_date=date(2026, 12, 1)))

    assert _texts(stub.item)["Gone date"] == "2026-12-01"
    assert stub.item["soldDate"] == "2026-12-01"
    assert (stub.item["soldTo"], stub.item["soldPrice"]) == ("", 0)


def test_given_away_appends_one_notes_line() -> None:
    stub = _Homebox(_item())

    result = _run(stub, Gone("Given away", recipient="Lisa", note="box of cables"))

    assert stub.item["notes"] == "Original notes\nGone: given away to Lisa · box of cables"
    assert stub.item["archived"] is True
    assert stub.item["soldTo"] == "", "only Sold fills the sold fields"
    assert result.message == "Gone: given away to Lisa"


@pytest.mark.parametrize(
    ("change", "line"),
    [
        (Gone("Thrown away", note="handle broke"), "Gone: thrown away · handle broke"),
        (Gone("Lost"), None),
        (Gone("Given away", recipient="Lisa"), "Gone: given away to Lisa"),
        (Gone("Thrown away", buyer="Max", price=3, recipient="Lisa"), None),
    ],
)
def test_the_notes_line_for_other_reasons(change: Gone, line: str | None) -> None:
    stub = _Homebox(_item(notes=""))

    _run(stub, change)

    assert stub.item["notes"] == (line or "")
    assert (stub.item["soldTo"], stub.item["soldPrice"]) == ("", 0)


def test_gone_on_a_lent_item_ends_the_loan() -> None:
    stub = _Homebox(_item(LENT))

    result = _run(stub, Gone("Lost"))

    assert not set(LENT) & _texts(stub.item).keys()
    assert result.state.loan is None


def test_gone_needs_a_known_reason_and_an_item_not_gone() -> None:
    with pytest.raises(HTTPException) as bad:
        _run(_Homebox(_item()), Gone("Burnt"))  # ty: ignore[invalid-argument-type]
    with pytest.raises(HTTPException) as already:
        _run(_Homebox(_item(SOLD_GONE, archived=True)), Gone("Lost"))

    assert (bad.value.status_code, already.value.status_code) == (422, 409)


def test_not_gone_after_all_clears_gone_and_sold_fields() -> None:
    stub = _Homebox(_item())
    _run(stub, Gone("Sold", buyer="Max", price=40.0, note="eBay"))

    result = _run(stub, NotGone())

    item = stub.item
    assert not set(GONE_FIELDS) & _texts(item).keys()
    assert item["archived"] is False
    assert (item["soldTo"], item["soldPrice"], item["soldNotes"]) == ("", 0, "")
    assert not item["soldDate"]
    assert _others(item) == _others(_item())
    assert result.message == "Not gone after all"
    assert result.state.status == "home"


def test_not_gone_removes_its_notes_line() -> None:
    stub = _Homebox(_item())
    _run(stub, Gone("Given away", recipient="Lisa", note="box of cables"))

    _run(stub, NotGone())

    assert stub.item["notes"] == "Original notes"


def test_not_gone_leaves_an_edited_line_alone() -> None:
    stub = _Homebox(_item())
    _run(stub, Gone("Given away", recipient="Lisa", note="box of cables"))
    edited = "Original notes\nGave it to Lisa, she may give it back"
    stub.item = {**stub.item, "notes": edited}

    _run(stub, NotGone())

    assert stub.item["notes"] == edited


def test_not_gone_finds_its_line_under_later_notes() -> None:
    stub = _Homebox(_item(notes=""))
    _run(stub, Gone("Thrown away", note="handle broke"))
    stub.item = {**stub.item, "notes": "Gone: thrown away · handle broke\nBin day was Monday"}

    _run(stub, NotGone())

    assert stub.item["notes"] == "Bin day was Monday"


def test_an_item_archived_in_homebox_is_gone_without_a_reason_and_comes_back() -> None:
    stub = _Homebox(_item(archived=True, notes="Gone: lost"))

    state = read_item_state(stub.item, TODAY)
    _run(stub, NotGone())

    assert state.status == "gone"
    assert state.gone is not None and (state.gone.reason, state.gone.date) == (None, None)
    assert stub.item["archived"] is False
    assert stub.item["notes"] == "Gone: lost", "no recorded reason: no line of ours to take out"


def test_archived_wins_over_a_loan() -> None:
    state = read_item_state(_item(LENT, archived=True), TODAY)

    assert state.status == "gone"
    assert state.loan is None


def test_gone_fields_on_an_item_not_archived_are_ignored_and_dropped_on_the_next_change() -> None:
    stub = _Homebox(_item(SOLD_GONE))
    assert read_item_state(stub.item, TODAY).status == "home"

    _run(stub, Lend("Jonas"))

    assert not set(GONE_FIELDS) & _texts(stub.item).keys()
    assert _texts(stub.item)["Lent to"] == "Jonas"


def test_not_gone_on_an_item_at_home_is_refused() -> None:
    stub = _Homebox(_item(SOLD_GONE))

    with pytest.raises(HTTPException) as refused:
        _run(stub, NotGone())

    assert refused.value.status_code == 409
    assert stub.update_calls == []


def test_lend_on_a_gone_item_brings_it_back_then_lends() -> None:
    stub = _Homebox(_item())
    _run(stub, Gone("Given away", recipient="Lisa"))

    result = _run(stub, Lend("Ben"))

    item = stub.item
    assert item["archived"] is False
    assert not set(GONE_FIELDS) & _texts(item).keys()
    assert item["notes"] == "Original notes"
    assert _texts(item)["Lent to"] == "Ben"
    assert result.message == "Back and lent to Ben"
    assert result.state.status == "lent"


def test_undo_of_gone_on_a_lent_item_puts_the_loan_back_and_unarchives() -> None:
    stub = _Homebox(_item(LENT))
    gone = _run(stub, Gone("Sold", buyer="Max", price=40.0))

    undone = _run(stub, Undo(gone.undo))

    item = stub.item
    assert item["archived"] is False
    assert {k: v for k, v in _texts(item).items() if k in LENT} == LENT
    assert not set(GONE_FIELDS) & _texts(item).keys()
    assert (item["soldTo"], item["soldPrice"], item["soldDate"]) == ("", 0, "")
    assert undone.state.status == "lent"


def test_undo_of_not_gone_makes_it_gone_again_with_its_line() -> None:
    stub = _Homebox(_item())
    _run(stub, Gone("Given away", recipient="Lisa", note="box of cables"))
    back = _run(stub, NotGone())

    _run(stub, Undo(back.undo))

    assert stub.item["archived"] is True
    assert stub.item["notes"] == "Original notes\nGone: given away to Lisa · box of cables"
    assert _texts(stub.item)["Gone reason"] == "Given away"


def test_undo_of_lend_on_a_gone_item_makes_it_gone_again() -> None:
    stub = _Homebox(_item())
    _run(stub, Gone("Lost"))
    lent = _run(stub, Lend("Ben"))

    _run(stub, Undo(lent.undo))

    assert stub.item["archived"] is True
    assert "Lent to" not in _texts(stub.item)
    assert _texts(stub.item)["Gone reason"] == "Lost"


def test_returned_on_a_gone_item_is_refused() -> None:
    with pytest.raises(HTTPException) as refused:
        _run(_Homebox(_item(LENT, archived=True)), Returned())

    assert refused.value.status_code == 409
