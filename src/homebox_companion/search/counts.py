"""Lent out and Gone counts for the nav and Home (spec #41, Counts): read from the index, so they
follow it after every refresh and write."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date

from .index import SearchIndex
from .query import _DUE_BACK, _LENT_TO, _day, _lent_order
from .records import IndexedItem


@dataclass(frozen=True)
class LoanRef:
    """An item on loan, as Home's card names it."""

    item: IndexedItem
    borrower: str
    due_back: str | None
    days_overdue: int


@dataclass(frozen=True)
class SearchCounts:
    lent: int
    """Items with a loan (gone ones excluded)."""
    overdue: int
    """Loans whose Due back is before ``today``."""
    gone: int
    first_overdue: LoanRef | None
    """The most overdue loan."""
    next_due: LoanRef | None
    """The loan due soonest that is not overdue (due today counts); none when no loan has a date."""


def _ref(item: IndexedItem, today: date) -> LoanRef:
    due = _day(item.field(_DUE_BACK))
    return LoanRef(
        item=item,
        borrower=item.field(_LENT_TO) or "",
        due_back=item.field(_DUE_BACK) or None,
        days_overdue=max((today - due).days, 0) if due else 0,
    )


def counts(index: SearchIndex, today: date) -> SearchCounts:
    """Lent, overdue (by ``today``, the device's date) and Gone counts of ``index``."""
    loans = _lent_order([i for i in index.items.values() if not i.gone and i.field(_LENT_TO)], today)
    overdue = [i for i in loans if (due := _day(i.field(_DUE_BACK))) and due < today]
    upcoming = next((i for i in loans[len(overdue) :] if _day(i.field(_DUE_BACK))), None)
    return SearchCounts(
        lent=len(loans),
        overdue=len(overdue),
        gone=sum(1 for i in index.items.values() if i.gone),
        first_overdue=_ref(overdue[0], today) if overdue else None,
        next_due=_ref(upcoming, today) if upcoming else None,
    )
