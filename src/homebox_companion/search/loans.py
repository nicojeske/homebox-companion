"""Reading loans and Gone dates off indexed items (spec #41): the state field names the companion
writes, their dates, and the order of the Lent out view. Shared by ``query`` (filters, ordering)
and ``counts`` (nav counts, Home's card)."""

from __future__ import annotations

from datetime import date

from .matching import fold
from .records import IndexedItem

# The state fields the companion writes (mirrors ``server/services/companion_fields.py``; the
# library never imports ``server/``).
LENT_TO = "Lent to"
LENT_SINCE = "Lent since"
DUE_BACK = "Due back"
GONE_DATE = "Gone date"


def day(text: str | None) -> date | None:
    """A field's ``YYYY-MM-DD`` date; ``None`` when empty or not a date."""
    try:
        return date.fromisoformat(text) if text else None
    except ValueError:
        return None


def is_lent(item: IndexedItem) -> bool:
    """On loan: a borrower is set and the item isn't gone."""
    return not item.gone and bool(item.field(LENT_TO))


def lent_order(items: list[IndexedItem], today: date) -> list[IndexedItem]:
    """Overdue first (most overdue on top), then by due date, then undated loans by Lent since
    (oldest first; no date last)."""
    far = date.max

    def key(item: IndexedItem) -> tuple[int, date, date, str]:
        due = day(item.field(DUE_BACK))
        since = day(item.field(LENT_SINCE)) or far
        if due is None:
            return (2, far, since, fold(item.name))
        return (0 if due < today else 1, due, since, fold(item.name))

    return sorted(items, key=key)
