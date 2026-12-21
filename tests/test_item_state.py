"""The item state service (spec #40, State changes): Lend, Returned and Undo, and the state read."""

from __future__ import annotations

import asyncio
from datetime import date
from typing import Any

import pytest
from fastapi import HTTPException

from server.services.item_state import Lend, Returned, Undo, change_item_state, read_item_state
from tests.test_items_update import FULL_ITEM, _StubHomeboxClient

TODAY = date(2026, 12, 19)


def _item(**state: str) -> dict[str, Any]:
    """FULL_ITEM (a Barcode, other text and number fields) with these state fields set, sold too."""
    fields = [
        *FULL_ITEM["fields"],
        {"id": "f5", "type": "text", "name": "Barcode", "textValue": "4006381333931"},
    ]
    fields += [
        {"id": f"s{i}", "type": "text", "name": name, "textValue": value}
        for i, (name, value) in enumerate(state.items())
    ]
    return {**FULL_ITEM, "fields": fields, "soldTo": "Max", "soldPrice": 40.5, "soldDate": "2025-03-01"}


LENT = {"Lent to": "Jonas", "Lent since": "2026-11-12", "Due back": "2026-12-01"}


class _Homebox(_StubHomeboxClient):
    """Applies each PUT to the stored item the way Homebox does (fields keep their ids)."""

    async def update_item(self, token: str, item_id: str, item_data: dict[str, Any]) -> dict[str, Any]:
        await super().update_item(token, item_id, item_data)
        fields = [{**f, "id": f.get("id") or f"new-{n}"} for n, f in enumerate(item_data["fields"])]
        self.item = {**self.item, **{k: v for k, v in item_data.items() if k != "parentId"}, "fields": fields}
        return self.item

    seed_values: list[str] = []  # noqa: RUF012 - read only: ``Lent to`` values Homebox lists

    async def get_field_values(self, token: str, field: str) -> list[str]:
        assert field == "Lent to"
        return self.seed_values

    async def get_item_path(self, token: str, item_id: str) -> list[dict[str, Any]]:
        return [{"id": "loc-a", "name": "Garage"}, {"id": item_id, "name": self.item["name"]}]


def _run(stub: _Homebox, change: Any, today: date = TODAY):
    return asyncio.run(change_item_state(stub, "t", "item-1", change, today=today))  # ty: ignore[invalid-argument-type]


def _texts(item: dict[str, Any]) -> dict[str, str]:
    return {f["name"]: f.get("textValue") for f in item["fields"]}


def test_lend_at_home_sets_the_three_fields_and_keeps_the_rest() -> None:
    stub = _Homebox(_item())

    result = _run(stub, Lend(borrower=" Jonas ", due_back=date(2026, 12, 24)))

    payload = stub.update_calls[0]
    texts = _texts(stub.item)
    assert texts["Lent to"] == "Jonas"
    assert texts["Lent since"] == "2026-12-19"
    assert texts["Due back"] == "2026-12-24"
    # Every other field is echoed with its id; archived and the sold fields stay.
    assert payload["fields"][:5] == _item()["fields"]
    assert (payload["archived"], payload["soldTo"], payload["soldPrice"], payload["soldDate"]) == (
        False,
        "Max",
        40.5,
        "2025-03-01",
    )
    assert result.message == "Lent to Jonas"
    assert result.state.status == "lent"


def test_lend_without_due_back_leaves_it_empty() -> None:
    stub = _Homebox(_item(**LENT))

    _run(stub, Lend(borrower="Ben"))

    assert "Due back" not in _texts(stub.item)


def test_lend_to_the_same_borrower_keeps_lent_since() -> None:
    stub = _Homebox(_item(**LENT))

    _run(stub, Lend(borrower="jonas", due_back=date(2027, 1, 10)))

    texts = _texts(stub.item)
    assert texts["Lent since"] == "2026-11-12"
    assert texts["Due back"] == "2027-01-10"


def test_the_same_borrower_is_matched_like_the_borrower_list_does() -> None:
    # Typed in Homebox with a double space and another case: still the same person (casefold,
    # spaces collapsed), so the loan keeps its Lent since.
    stub = _Homebox(_item(**{**LENT, "Lent to": "Jonas  STRASSE"}))

    _run(stub, Lend(borrower="jonas straße"))

    assert _texts(stub.item)["Lent since"] == "2026-11-12"


def test_lend_to_a_new_borrower_resets_lent_since_to_today() -> None:
    stub = _Homebox(_item(**LENT))

    _run(stub, Lend(borrower="Ben"))

    assert _texts(stub.item)["Lent since"] == "2026-12-19"
    assert _texts(stub.item)["Lent to"] == "Ben"


def test_an_explicit_lent_since_wins() -> None:
    stub = _Homebox(_item())

    _run(stub, Lend(borrower="Jonas", lent_since=date(2026, 12, 1)))

    assert _texts(stub.item)["Lent since"] == "2026-12-01"


def test_lend_refuses_due_back_before_the_kept_lent_since() -> None:
    stub = _Homebox(_item(**LENT))

    with pytest.raises(HTTPException) as refused:
        _run(stub, Lend(borrower="Jonas", due_back=date(2026, 11, 1)))

    assert (refused.value.status_code, refused.value.detail) == (422, "Due back is before Lent since")
    assert stub.update_calls == []


def test_lend_needs_a_borrower() -> None:
    stub = _Homebox(_item())

    with pytest.raises(HTTPException) as refused:
        _run(stub, Lend(borrower="  "))

    assert refused.value.status_code == 422
    assert stub.update_calls == []


def test_returned_clears_the_three_fields_only() -> None:
    stub = _Homebox(_item(**LENT))

    result = _run(stub, Returned())

    texts = _texts(stub.item)
    assert not {"Lent to", "Lent since", "Due back"} & texts.keys()
    assert texts["Barcode"] == "4006381333931"
    assert stub.item["soldTo"] == "Max"
    assert result.message == "Returned"
    assert result.state.status == "home"


def test_returned_on_an_item_at_home_is_refused() -> None:
    stub = _Homebox(_item())

    with pytest.raises(HTTPException) as refused:
        _run(stub, Returned())

    assert refused.value.status_code == 409
    assert stub.update_calls == []


def test_undo_of_returned_puts_the_loan_back() -> None:
    stub = _Homebox(_item(**LENT))
    returned = _run(stub, Returned())

    undone = _run(stub, Undo(returned.undo))

    assert {k: v for k, v in _texts(stub.item).items() if k in LENT} == LENT
    assert undone.state.status == "lent"


def test_undo_of_a_first_lend_brings_it_home() -> None:
    stub = _Homebox(_item())
    lent = _run(stub, Lend(borrower="Jonas"))

    _run(stub, Undo(lent.undo))

    assert not {"Lent to", "Lent since", "Due back"} & _texts(stub.item).keys()
    assert [f["id"] for f in stub.item["fields"]] == ["f1", "f2", "f3", "f4", "f5"]


def test_undo_of_a_replaced_loan_restores_the_old_one() -> None:
    stub = _Homebox(_item(**LENT))
    lent = _run(stub, Lend(borrower="Ben"))

    _run(stub, Undo(lent.undo))

    assert {k: v for k, v in _texts(stub.item).items() if k in LENT} == LENT


def test_undo_is_refused_once_the_item_changed_since() -> None:
    stub = _Homebox(_item(**LENT))
    returned = _run(stub, Returned())
    _run(stub, Lend(borrower="Ben"))

    with pytest.raises(HTTPException) as refused:
        _run(stub, Undo(returned.undo))

    assert refused.value.status_code == 409
    assert _texts(stub.item)["Lent to"] == "Ben"


def test_state_of_an_item_at_home() -> None:
    state = read_item_state(_item(), TODAY)

    assert state.status == "home"
    assert state.loan is None


def test_state_of_a_lent_item_due_later() -> None:
    state = read_item_state(_item(**{**LENT, "Due back": "2026-12-24"}), TODAY)

    assert state.status == "lent"
    assert state.loan is not None
    assert (state.loan.lentTo, state.loan.lentSince, state.loan.dueBack) == ("Jonas", "2026-11-12", "2026-12-24")
    assert (state.loan.overdue, state.loan.dueToday, state.loan.daysOverdue) == (False, False, 0)


def test_due_today_is_not_overdue() -> None:
    state = read_item_state(_item(**{**LENT, "Due back": "2026-12-19"}), TODAY)

    assert state.loan is not None
    assert (state.loan.overdue, state.loan.dueToday, state.loan.daysOverdue) == (False, True, 0)


def test_a_past_due_back_is_overdue_by_whole_days() -> None:
    state = read_item_state(_item(**LENT), TODAY)

    assert state.loan is not None
    assert (state.loan.overdue, state.loan.dueToday, state.loan.daysOverdue) == (True, False, 18)


def test_a_loan_without_due_back_or_with_a_bad_date_is_never_overdue() -> None:
    no_due = read_item_state(_item(**{"Lent to": "Jonas"}), TODAY)
    bad = read_item_state(_item(**{"Lent to": "Jonas", "Due back": "soon"}), TODAY)

    assert no_due.loan is not None and no_due.loan.dueBack is None and not no_due.loan.overdue
    assert bad.loan is not None and not bad.loan.overdue
