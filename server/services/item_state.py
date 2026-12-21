"""The item state service (spec #40, State changes): the one place that changes an item's state.

The item page, chat and later the move task and bulk actions all call ``change_item_state``.
A change is a small frozen dataclass; ``_plan`` turns it into a ``StateWrite`` (the custom
fields and ``EntityUpdate`` keys it sets, ``None`` = cleared) and the toast's words. The
service then makes one GET-merge-PUT (``entity_update_payload`` + ``merge_custom_fields``), so
every other custom field keeps its id and ``archived`` and the sold fields are echoed, and
answers with a snapshot (``StateUndo``: what was there before, what it wrote) that the ``Undo``
change writes back through the same path. No history is kept.

Adding a change (Gone, Not gone after all, Move): a dataclass, a ``_plan`` case calling one
planning function, and, if it writes a name not yet in ``UNDOABLE_FIELDS`` /
``UNDOABLE_ENTITY_KEYS``, that name. Dates are text custom fields in ``YYYY-MM-DD``; "today"
is the caller's (the device's local date, see ``server.dependencies.get_local_date``).
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from typing import TYPE_CHECKING, Any

from fastapi import HTTPException
from loguru import logger

from server.schemas.item_state import ItemState, LoanState, StateChangeResponse, StateUndo, StateWrite
from server.services.entity_writes import entity_update_payload, get_entity_or_404, require_unchanged
from server.services.item_fields import merge_custom_fields
from server.services.product_barcodes import DUE_BACK_FIELD, LENT_SINCE_FIELD, LENT_TO_FIELD, STATE_FIELDS

if TYPE_CHECKING:
    from homebox_companion import HomeboxClient

UNDOABLE_FIELDS = frozenset(STATE_FIELDS)
"""Custom fields an Undo may write back: the ones state changes touch."""
UNDOABLE_ENTITY_KEYS = frozenset({"archived", "soldDate", "soldTo", "soldPrice", "soldNotes", "notes", "parentId"})
"""``EntityUpdate`` keys an Undo may write back (Gone, Not gone after all and Move use them)."""


@dataclass(frozen=True)
class Lend:
    """Lend the item (at home: a new loan; lent out: replaces the loan).

    ``lent_since`` omitted: kept when the borrower stays the same (case and surrounding spaces
    ignored), else today. ``due_back`` omitted: no due date. The borrower is written as given
    (trimmed); the Borrower list's spelling rule is the caller's (#89).
    """

    borrower: str
    lent_since: date | None = None
    due_back: date | None = None


@dataclass(frozen=True)
class Returned:
    """The loan is over: clear the three lent fields. The item keeps its location."""


@dataclass(frozen=True)
class Undo:
    """Write a change's snapshot back, while the item still carries what that change wrote."""

    snapshot: StateUndo


type StateChange = Lend | Returned | Undo


def _text(item: dict[str, Any], name: str) -> str | None:
    """A custom field's text, or ``None`` when the field is missing or blank."""
    for field in item.get("fields") or []:
        if field.get("name") == name:
            value = (field.get("textValue") or "").strip()
            return value or None
    return None


def _date(text: str | None) -> date | None:
    try:
        return date.fromisoformat(text) if text else None
    except ValueError:
        return None


def read_item_state(item: dict[str, Any], today: date) -> ItemState:
    """The state of ``item`` (as Homebox returned it) on the day ``today``."""
    lent_to = _text(item, LENT_TO_FIELD)
    if not lent_to:
        return ItemState()
    due_text = _text(item, DUE_BACK_FIELD)
    due = _date(due_text)
    days_overdue = max((today - due).days, 0) if due else 0
    return ItemState(
        status="lent",
        loan=LoanState(
            lentTo=lent_to,
            lentSince=_text(item, LENT_SINCE_FIELD),
            dueBack=due_text,
            overdue=days_overdue > 0,
            dueToday=due == today,
            daysOverdue=days_overdue,
        ),
    )


# ---------------------------------------------------------------------------------------------
# Planning: one function per change
# ---------------------------------------------------------------------------------------------


def _lend(item: dict[str, Any], change: Lend, today: date) -> tuple[StateWrite, str]:
    borrower = change.borrower.strip()
    if not borrower:
        raise HTTPException(status_code=422, detail="Who is it lent to?")
    current = _text(item, LENT_TO_FIELD)
    same_borrower = current is not None and current.casefold() == borrower.casefold()
    since = change.lent_since or (_date(_text(item, LENT_SINCE_FIELD)) if same_borrower else None) or today
    write = StateWrite(
        fields={
            LENT_TO_FIELD: borrower,
            LENT_SINCE_FIELD: since.isoformat(),
            DUE_BACK_FIELD: change.due_back.isoformat() if change.due_back else None,
        }
    )
    return write, f"Lent to {borrower}"


def _returned(item: dict[str, Any]) -> tuple[StateWrite, str]:
    if not _text(item, LENT_TO_FIELD):
        raise HTTPException(status_code=409, detail=f"{item.get('name') or 'This item'} is not lent out")
    return StateWrite(fields=dict.fromkeys((LENT_TO_FIELD, LENT_SINCE_FIELD, DUE_BACK_FIELD))), "Returned"


def _undo(item: dict[str, Any], snapshot: StateUndo) -> tuple[StateWrite, str]:
    for write in (snapshot.before, snapshot.after):
        if not (write.fields.keys() <= UNDOABLE_FIELDS and write.entity.keys() <= UNDOABLE_ENTITY_KEYS):
            raise HTTPException(status_code=422, detail="This change cannot be undone")
    require_unchanged(_values_of(item, snapshot.after) == _values_of_write(snapshot.after), _CHANGED_SINCE)
    return snapshot.before, "Undone"


_CHANGED_SINCE = "The item has changed since; nothing was undone"


def _plan(item: dict[str, Any], change: StateChange, today: date) -> tuple[StateWrite, str]:
    match change:
        case Lend():
            return _lend(item, change, today)
        case Returned():
            return _returned(item)
        case Undo():
            return _undo(item, change.snapshot)


# ---------------------------------------------------------------------------------------------
# Snapshot and write
# ---------------------------------------------------------------------------------------------


def _current(item: dict[str, Any], write: StateWrite) -> StateWrite:
    """What ``item`` carries now under the names ``write`` touches (its snapshot's ``before``)."""
    payload = entity_update_payload(item)
    return StateWrite(
        fields={name: _text(item, name) for name in write.fields},
        entity={key: payload.get(key) for key in write.entity},
    )


def _values_of_write(write: StateWrite) -> tuple[dict[str, Any], dict[str, Any]]:
    """A write's values compared loosely: blank, ``None``, ``0`` and ``False`` all mean unset."""
    return (
        {name: (value or "").strip() or None for name, value in write.fields.items()},
        {key: value or None for key, value in write.entity.items()},
    )


def _values_of(item: dict[str, Any], write: StateWrite) -> tuple[dict[str, Any], dict[str, Any]]:
    return _values_of_write(_current(item, write))


async def change_item_state(
    client: HomeboxClient, token: str, item_id: str, change: StateChange, *, today: date
) -> StateChangeResponse:
    """Make one state change on the item: one GET-merge-PUT. 404 for a missing item, 409 when the
    change does not apply (Returned at home, an Undo after the item changed), 422 for bad input."""
    item = await get_entity_or_404(client, token, item_id)
    write, message = _plan(item, change, today)
    before = _current(item, write)
    payload = entity_update_payload(item)
    payload.update(write.entity)
    payload["fields"] = merge_custom_fields(item.get("fields"), write.fields)
    logger.info(f"Item state change on {item_id}: {message}")
    updated = await client.update_item(token, item_id, payload)
    return StateChangeResponse(
        message=message,
        undo=StateUndo(before=before, after=write),
        state=read_item_state(updated or item, today),
    )
