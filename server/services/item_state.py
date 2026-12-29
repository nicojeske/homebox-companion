"""The item state service (spec #40, State changes): the one place that changes an item's state.

The item page, chat and later the move task and bulk actions all call ``change_item_state``.
A change is a small frozen dataclass; ``_plan`` turns it into a ``StateWrite`` (the custom
fields and ``EntityUpdate`` keys it sets, ``None`` = cleared) and the toast's words. The
service then makes one GET-merge-PUT (``entity_update_payload`` + ``merge_custom_fields``), so
every other custom field keeps its id and ``archived`` and the sold fields are echoed, and
answers with a snapshot (``StateUndo``: what was there before, what it wrote) that the ``Undo``
change writes back through the same path. No history is kept.

Gone (spec #40, States in Homebox): Homebox's ``archived`` is the truth. ``Gone`` sets it with
``Gone reason`` / ``Gone date``, for Sold also Homebox's sold fields, for the other reasons one
Notes line (``Gone: given away to Lisa · box of cables``); ``NotGone`` takes all of that back
(the Notes line only while it still reads as one ``Gone`` writes for the recorded reason). Lend
on a gone item brings it back first; ``MoveGone`` (the location service's delete) moves one and
keeps it gone; ``Relocate`` (Merge locations) moves any item and keeps its loan or gone state.
``Gone reason`` / ``Gone date`` on an item that isn't archived are ignored and
dropped by its next change (``_plan``).

``FromDraft`` (Quick-add's Update this item, spec #42) is the one change that writes more than state: a
draft's empty-field fills, Asset ID and ``Barcode`` plus an optional ``Move``, in one write, with
the same Undo (``DRAFT_KEYS``, ``assetId`` and ``Barcode`` are undoable for it).

Adding a change: a dataclass, a ``_plan`` case calling one planning function, and, if it
writes a name not yet in ``UNDOABLE_FIELDS`` / ``UNDOABLE_ENTITY_KEYS``, that name. A change that
also brings a gone item back merges ``_back(item)`` into its write (see ``_lend``).

Lend from any caller goes through ``lend_with_borrowers`` (the Borrower list's spelling rule,
then the change, then the name remembered); the other changes through ``change_item_state``.
Dates are text custom fields in ``YYYY-MM-DD``; "today" is the caller's (the device's local
date, see ``server.dependencies.get_local_date``).
"""

from __future__ import annotations

import re
from dataclasses import dataclass, replace
from dataclasses import field as dataclass_field
from datetime import date
from typing import TYPE_CHECKING, Any, get_args

from fastapi import HTTPException
from loguru import logger

from homebox_companion.core.messages import short_name
from homebox_companion.homebox.payloads import entity_update_payload, parent_ref
from server.schemas.item_state import (
    DRAFT_KEYS,
    GoneReason,
    GoneState,
    ItemState,
    LoanState,
    MoveResponse,
    StateChangeResponse,
    StateUndo,
    StateWrite,
)
from server.services.asset_ids import is_tagged
from server.services.borrowers import Borrowers, borrower_key, lent_to_values
from server.services.companion_fields import (
    BARCODE_FIELD,
    DUE_BACK_FIELD,
    GONE_DATE_FIELD,
    GONE_REASON_FIELD,
    LENT_SINCE_FIELD,
    LENT_TO_FIELD,
    STATE_FIELDS,
)
from server.services.entity_writes import get_entity_or_404, is_location, require_unchanged
from server.services.item_fields import merge_custom_fields

if TYPE_CHECKING:
    from homebox_companion import HomeboxClient
    from homebox_companion.search import SearchIndex

UNDOABLE_FIELDS = frozenset({*STATE_FIELDS, BARCODE_FIELD})
"""Custom fields an Undo may write back: the ones state changes touch, and ``Barcode`` (FromDraft)."""
UNDOABLE_ENTITY_KEYS = frozenset(
    {
        "archived",
        "soldDate",
        "soldTo",
        "soldPrice",
        "soldNotes",
        "notes",
        "parentId",
        "assetId",
        "tagIds",
        "quantity",
        *DRAFT_KEYS,
    }
)
"""``EntityUpdate`` keys an Undo may write back (the state, tag and quantity changes use them)."""


@dataclass(frozen=True)
class Lend:
    """Lend the item (at home: a new loan; lent out: replaces the loan).

    ``lent_since`` omitted: kept when the borrower stays the same (``borrower_key``: case and
    spaces ignored), else today. ``due_back`` omitted: no due date; a past one, even before Lent
    since, is allowed (the loan reads overdue). The borrower is written as given (trimmed); the
    Borrower list's spelling rule is the caller's (``lend_with_borrowers``).
    """

    borrower: str
    lent_since: date | None = None
    due_back: date | None = None


@dataclass(frozen=True)
class Returned:
    """The loan is over: clear the three lent fields. The item keeps its location."""


@dataclass(frozen=True)
class Undo:
    """Write a change's snapshot back, while the item still carries what that change wrote.

    ``force`` skips that check (the Move task's and bulk actions' Undo: it touches only the
    snapshot's fields and does not ask whether anything else changed them since).
    """

    snapshot: StateUndo
    force: bool = False


@dataclass(frozen=True)
class Gone:
    """The item left the household: ends any loan, archives it, records why and when.

    ``gone_date`` omitted: today. Sold fills Homebox's sold fields (``buyer``, ``price``, ``note``);
    the other reasons append ``recipient`` (Given away only) and ``note`` to Notes as one line.
    What a reason doesn't take is ignored.
    """

    reason: GoneReason
    gone_date: date | None = None
    buyer: str | None = None
    price: float | None = None
    recipient: str | None = None
    note: str | None = None


@dataclass(frozen=True)
class NotGone:
    """Not gone after all: un-archive, clear the gone and sold fields, take the Notes line out."""


@dataclass(frozen=True)
class Move:
    """Move the item to a location, or into a container item (Homebox lets an item's parent be an
    item). The destination always wins: a lent item's loan ends, a gone item comes back.
    ``location_name`` is filled in by ``change_item_state`` (it looks the destination up: 404 when
    missing; 422 for the item itself, an item inside it or a gone item)."""

    location_id: str
    location_name: str = ""


@dataclass(frozen=True)
class MoveGone:
    """Move a gone item to another location and keep it gone (the location service's delete
    moves what is left in a place this way). 409 for an item that is not gone. ``location_name``
    is filled in by ``change_item_state`` like ``Move``'s."""

    location_id: str
    location_name: str = ""


@dataclass(frozen=True)
class Relocate:
    """Put the item in another location and keep its state (Merge locations, spec #45): a loan
    stays, a gone item stays gone. A merge is not a move to a destination. 409 when it is in
    that location already. ``location_name`` is filled in by ``change_item_state`` like ``Move``'s."""

    location_id: str
    location_name: str = ""
    container: bool = False
    """The destination is a container item, not a location (the duplicate keep moves the children of
    a deleted duplicate into the kept item)."""


@dataclass(frozen=True)
class FromDraft:
    """Quick-add's "Update this item" (spec #42): a draft's values on an existing item, in one write.

    Nothing is overwritten: ``values`` (keys in ``DRAFT_KEYS``) and ``barcode`` fill only what is
    empty on the item, ``asset_id`` goes on only while the item is not Tagged. ``location_id`` moves
    it with ``Move``'s rules (a lent item is returned, a gone item comes back; at home in the same
    place nothing is written for it). 409 when there is nothing left to write. The caller has
    checked ``asset_id`` against the Asset ID rule (``check_asset_id``) and normalised ``barcode``.
    """

    values: dict[str, Any] = dataclass_field(default_factory=dict)
    asset_id: str | None = None
    barcode: str | None = None
    location_id: str | None = None
    location_name: str = ""


@dataclass(frozen=True)
class AddQuantity:
    """One more of these (spec #192): ``count`` more on the quantity read for this write, so a change
    made elsewhere isn't lost. Location and loan stay. 409 for a gone item."""

    count: int


@dataclass(frozen=True)
class AddTag:
    """Put a Tag on the item (bulk Add tag, spec #44). 409 when it carries the Tag already."""

    tag_id: str


@dataclass(frozen=True)
class RemoveTag:
    """Take a Tag off the item, the others stay. 409 when it does not carry the Tag."""

    tag_id: str


@dataclass(frozen=True)
class MergeTags:
    """Tag merge (Cleanup, spec #45): the merged Tags come off the item and the survivor goes on once.

    The item's other Tags stay and the order is kept. 409 when it carries none of the merged Tags.
    """

    survivor_id: str
    merged_ids: tuple[str, ...]


@dataclass(frozen=True)
class Keep:
    """The duplicate keep's one write on the kept item (spec #45, Cleanup): fills, takes, Tags, Asset ID.

    ``fills`` / ``field_fills`` (``EntityUpdate`` keys / custom field names) only go on what is empty
    on the item now; ``takes`` / ``field_takes`` replace what is there (a taken location is
    ``{"parentId": id}``: the item keeps its loan or gone state, unlike ``Move``). ``add_tag_ids``
    join the Tags it carries (the union). ``asset_id`` is a number the caller has already cleared
    from the deleted items. Nothing to write is not an error: the write is a plain echo.
    """

    fills: dict[str, Any] = dataclass_field(default_factory=dict)
    takes: dict[str, Any] = dataclass_field(default_factory=dict)
    field_fills: dict[str, str] = dataclass_field(default_factory=dict)
    field_takes: dict[str, str] = dataclass_field(default_factory=dict)
    add_tag_ids: list[str] = dataclass_field(default_factory=list)
    asset_id: str | None = None


type StateChange = (
    Lend
    | Returned
    | Gone
    | NotGone
    | Move
    | MoveGone
    | Relocate
    | FromDraft
    | AddQuantity
    | AddTag
    | RemoveTag
    | MergeTags
    | Keep
    | Undo
)

GONE_REASONS: tuple[str, ...] = get_args(GoneReason.__value__)
_LINE_REASONS = ("Given away", "Thrown away", "Lost")
"""The reasons that record their details as a Notes line (Sold uses Homebox's sold fields)."""
_UNSOLD = {"soldDate": "", "soldTo": "", "soldPrice": 0, "soldNotes": ""}
"""Homebox's sold fields as an item that was never sold reads them back."""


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


def _clean(text: str | None) -> str | None:
    return (text or "").strip() or None


def _gone_reason(item: dict[str, Any]) -> str | None:
    """The recorded ``Gone reason``, or ``None`` when it is missing or not one of the four."""
    reason = _text(item, GONE_REASON_FIELD)
    return reason if reason in GONE_REASONS else None


def _name(item: dict[str, Any]) -> str:
    return short_name(item.get("name") or "This item")


def read_item_state(item: dict[str, Any], today: date) -> ItemState:
    """The state of ``item`` (as Homebox returned it) on the day ``today``. Archived wins: a gone
    item has no loan, whatever its fields say."""
    if item.get("archived"):
        reason = _gone_reason(item)
        sold = reason == "Sold"
        return ItemState(
            status="gone",
            gone=GoneState(
                reason=reason,  # ty: ignore[invalid-argument-type] - one of GONE_REASONS
                date=_text(item, GONE_DATE_FIELD) if reason else None,
                buyer=_clean(item.get("soldTo")) if sold else None,
                price=(item.get("soldPrice") or None) if sold else None,
            ),
        )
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
    if item.get("archived"):
        back = _back(item)
        lend, _ = _lend(_without_loan(item), change, today)  # as at home: a new loan
        return StateWrite(fields={**back.fields, **lend.fields}, entity=back.entity), f"Back and lent to {borrower}"
    current = _text(item, LENT_TO_FIELD)
    same_borrower = current is not None and borrower_key(current) == borrower_key(borrower)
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
    if not _text(item, LENT_TO_FIELD) or item.get("archived"):
        raise HTTPException(status_code=409, detail=f"{_name(item)} is not lent out")
    return StateWrite(fields=dict.fromkeys(_LOAN_FIELDS)), "Returned"


_LOAN_FIELDS = (LENT_TO_FIELD, LENT_SINCE_FIELD, DUE_BACK_FIELD)


def _without_loan(item: dict[str, Any]) -> dict[str, Any]:
    """A gone ``item`` as if it were at home: no ``archived``, no leftover loan fields (they start
    no "same borrower")."""
    fields = [f for f in item.get("fields") or [] if f.get("name") not in _LOAN_FIELDS]
    return {**item, "archived": False, "fields": fields}


def _notes_line(reason: str, who: str | None, note: str | None) -> str | None:
    """The Notes line Gone appends for a reason other than Sold, e.g.
    ``Gone: given away to Lisa · box of cables``; ``None`` when there is nothing to say."""
    if not (who or note):
        return None
    line = f"Gone: {reason.lower()}" + (f" to {who}" if who else "")
    return f"{line} · {note}" if note else line


def _gone(item: dict[str, Any], change: Gone, today: date) -> tuple[StateWrite, str]:
    if change.reason not in GONE_REASONS:
        raise HTTPException(status_code=422, detail="Why is it gone? Sold, Given away, Thrown away or Lost")
    if change.price is not None and change.price < 0:
        raise HTTPException(status_code=422, detail="The price cannot be negative")
    if item.get("archived"):
        raise HTTPException(status_code=409, detail=f"{_name(item)} is already gone")
    day = (change.gone_date or today).isoformat()
    who = _clean({"Sold": change.buyer, "Given away": change.recipient}.get(change.reason))
    note = _clean(change.note)
    entity: dict[str, Any] = {"archived": True}
    if change.reason == "Sold":
        entity.update(soldDate=day, soldTo=who or "", soldPrice=change.price or 0, soldNotes=note or "")
    elif line := _notes_line(change.reason, who, note):
        notes = (item.get("notes") or "").rstrip("\n")
        entity["notes"] = f"{notes}\n{line}" if notes else line
    fields: dict[str, str | None] = {
        **dict.fromkeys(_LOAN_FIELDS),
        GONE_REASON_FIELD: change.reason,
        GONE_DATE_FIELD: day,
    }
    return StateWrite(fields=fields, entity=entity), f"Gone: {change.reason.lower()}" + (f" to {who}" if who else "")


def _back(item: dict[str, Any]) -> StateWrite:
    """What brings a gone item back: un-archived, gone and sold fields cleared, its Notes line out."""
    entity: dict[str, Any] = {"archived": False, **_UNSOLD}
    notes = _notes_without_line(item.get("notes") or "", _gone_reason(item))
    if notes is not None:
        entity["notes"] = notes
    return StateWrite(fields=dict.fromkeys((GONE_REASON_FIELD, GONE_DATE_FIELD)), entity=entity)


def _notes_without_line(notes: str, reason: str | None) -> str | None:
    """``notes`` without the last line that reads as one ``Gone`` writes for ``reason``, or ``None``
    when there is none: a line edited out of that shape (or no recorded reason) leaves Notes alone.
    Homebox keeps no copy of the line, so its shape is how it is recognised."""
    if reason not in _LINE_REASONS:
        return None
    to = " to .+?" if reason == "Given away" else ""
    shape = re.compile(rf"Gone: {re.escape(reason.lower())}(?:{to})?(?: · .+)?")
    lines = notes.split("\n")
    for index in reversed(range(len(lines))):
        if shape.fullmatch(lines[index].strip()):
            return "\n".join(lines[:index] + lines[index + 1 :])
    return None


def _not_gone(item: dict[str, Any]) -> tuple[StateWrite, str]:
    if not item.get("archived"):
        raise HTTPException(status_code=409, detail=f"{_name(item)} is not gone")
    return _back(item), "Not gone after all"


def _home_there(item: dict[str, Any], location_id: str) -> bool:
    """The item is at home in that location: a move there would change nothing."""
    return parent_ref(item).get("id") == location_id and not item.get("archived") and not _text(item, LENT_TO_FIELD)


def _move(item: dict[str, Any], change: Move) -> tuple[StateWrite, str]:
    """The destination wins. Already there: a lent item is just returned, a gone item just comes
    back; only an item at home there has nothing to change (409)."""
    stays = parent_ref(item).get("id") == change.location_id
    entity: dict[str, Any] = {"parentId": change.location_id}
    if item.get("archived"):
        back = _back(item)
        return StateWrite(fields=back.fields, entity={**back.entity, **entity}), (
            "Not gone after all" if stays else "Back and moved"
        )
    if _text(item, LENT_TO_FIELD):
        return StateWrite(fields=dict.fromkeys(_LOAN_FIELDS), entity=entity), (
            "Returned" if stays else "Returned and moved"
        )
    if _home_there(item, change.location_id):
        raise HTTPException(status_code=409, detail=f"{_name(item)} is already in {change.location_name}")
    return StateWrite(entity=entity), f"Moved to {change.location_name}"


def _move_gone(item: dict[str, Any], change: MoveGone) -> tuple[StateWrite, str]:
    if not item.get("archived"):
        raise HTTPException(status_code=409, detail=f"{_name(item)} is not gone")
    return StateWrite(entity={"parentId": change.location_id}), f"Moved to {change.location_name}"


def _relocate(item: dict[str, Any], change: Relocate) -> tuple[StateWrite, str]:
    if parent_ref(item).get("id") == change.location_id:
        raise HTTPException(status_code=409, detail=f"{_name(item)} is already in {change.location_name}")
    return StateWrite(entity={"parentId": change.location_id}), f"Moved to {change.location_name}"


def _is_blank(value: Any) -> bool:
    return value is None or value == 0 or (isinstance(value, str) and not value.strip())


def _from_draft(item: dict[str, Any], change: FromDraft) -> tuple[StateWrite, str]:
    unknown = change.values.keys() - set(DRAFT_KEYS)
    if unknown:
        raise HTTPException(status_code=422, detail=f"Cannot fill {', '.join(sorted(unknown))}")
    entity: dict[str, Any] = {
        key: value for key, value in change.values.items() if not _is_blank(value) and _is_blank(item.get(key))
    }
    if change.asset_id and not is_tagged(item.get("assetId")):
        entity["assetId"] = change.asset_id
    fields: dict[str, str | None] = {}
    if change.barcode and not _text(item, BARCODE_FIELD):
        fields[BARCODE_FIELD] = change.barcode
    if change.location_id:
        if not _home_there(item, change.location_id):
            moved, _ = _move(item, Move(change.location_id, change.location_name))
            fields.update(moved.fields)
            entity.update(moved.entity)
    if not fields and not entity:
        raise HTTPException(status_code=409, detail=f"There is nothing to add to {_name(item)}")
    return StateWrite(fields=fields, entity=entity), "Updated from your draft"


def _add_quantity(item: dict[str, Any], change: AddQuantity) -> tuple[StateWrite, str]:
    if item.get("archived"):
        raise HTTPException(status_code=409, detail=f"{_name(item)} is gone")
    total = entity_update_payload(item)["quantity"] + change.count
    return StateWrite(entity={"quantity": total}), f"Now {total:g} of {_name(item)}"


def _tag_ids(item: dict[str, Any]) -> list[str]:
    return list(entity_update_payload(item)["tagIds"])


def _add_tag(item: dict[str, Any], change: AddTag) -> tuple[StateWrite, str]:
    ids = _tag_ids(item)
    if change.tag_id in ids:
        raise HTTPException(status_code=409, detail=f"{_name(item)} has that tag already")
    return StateWrite(entity={"tagIds": [*ids, change.tag_id]}), "Tag added"


def _remove_tag(item: dict[str, Any], change: RemoveTag) -> tuple[StateWrite, str]:
    ids = _tag_ids(item)
    if change.tag_id not in ids:
        raise HTTPException(status_code=409, detail=f"{_name(item)} does not have that tag")
    return StateWrite(entity={"tagIds": [i for i in ids if i != change.tag_id]}), "Tag removed"


def _merge_tags(item: dict[str, Any], change: MergeTags) -> tuple[StateWrite, str]:
    ids = _tag_ids(item)
    merged = set(change.merged_ids) - {change.survivor_id}
    if not merged.intersection(ids):
        raise HTTPException(status_code=409, detail=f"{_name(item)} has none of those tags")
    kept = [i for i in ids if i not in merged and i != change.survivor_id]
    return StateWrite(entity={"tagIds": [*kept, change.survivor_id]}), "Tags merged"


def _keep(item: dict[str, Any], change: Keep) -> tuple[StateWrite, str]:
    entity: dict[str, Any] = {key: value for key, value in change.fills.items() if _is_blank(item.get(key))}
    entity.update(change.takes)
    fields = {name: value for name, value in change.field_fills.items() if not _text(item, name)}
    fields.update(change.field_takes)
    ids = _tag_ids(item)
    added = [tag for tag in dict.fromkeys(change.add_tag_ids) if tag not in ids]
    if added:
        entity["tagIds"] = [*ids, *added]
    if change.asset_id:
        entity["assetId"] = change.asset_id
    return StateWrite(fields=fields, entity=entity), "Kept"


def _undo(item: dict[str, Any], snapshot: StateUndo, *, force: bool = False) -> tuple[StateWrite, str]:
    for write in (snapshot.before, snapshot.after):
        if not (write.fields.keys() <= UNDOABLE_FIELDS and write.entity.keys() <= UNDOABLE_ENTITY_KEYS):
            raise HTTPException(status_code=422, detail="This change cannot be undone")
    if not force:
        require_unchanged(_values_of(item, snapshot.after) == _values_of_write(snapshot.after), _CHANGED_SINCE)
    return snapshot.before, "Undone"


_CHANGED_SINCE = "The item has changed since; nothing was undone"


def _plan(item: dict[str, Any], change: StateChange, today: date) -> tuple[StateWrite, str]:
    match change:
        case Lend():
            write, message = _lend(item, change, today)
        case Returned():
            write, message = _returned(item)
        case Gone():
            write, message = _gone(item, change, today)
        case NotGone():
            write, message = _not_gone(item)
        case Move():
            write, message = _move(item, change)
        case MoveGone():
            write, message = _move_gone(item, change)
        case Relocate():
            write, message = _relocate(item, change)
        case FromDraft():
            write, message = _from_draft(item, change)
        case AddQuantity():
            write, message = _add_quantity(item, change)
        case AddTag():
            write, message = _add_tag(item, change)
        case RemoveTag():
            write, message = _remove_tag(item, change)
        case MergeTags():
            write, message = _merge_tags(item, change)
        case Keep():
            write, message = _keep(item, change)
        case Undo():
            return _undo(item, change.snapshot, force=change.force)
    return _drop_stale_gone(item, write), message


def _drop_stale_gone(item: dict[str, Any], write: StateWrite) -> StateWrite:
    """``Gone reason`` / ``Gone date`` on an item that isn't archived mean nothing: a change drops them."""
    if item.get("archived"):
        return write
    stale = [name for name in (GONE_REASON_FIELD, GONE_DATE_FIELD) if _text(item, name) and name not in write.fields]
    if not stale:
        return write
    return StateWrite(fields={**write.fields, **dict.fromkeys(stale)}, entity=write.entity)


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
        {key: (sorted(value) if key == "tagIds" else value) or None for key, value in write.entity.items()},
    )


def _values_of(item: dict[str, Any], write: StateWrite) -> tuple[dict[str, Any], dict[str, Any]]:
    return _values_of_write(_current(item, write))


async def _is_inside(client: HomeboxClient, token: str, entity_id: str, item_id: str) -> bool:
    """``entity_id`` sits in ``item_id``, at any depth. Read from Homebox, never the search index."""
    path = await client.get_item_path(token, entity_id)
    return any(segment.get("id") == item_id for segment in path)


async def _check_container(
    client: HomeboxClient, token: str, item: dict[str, Any], item_id: str, container: dict[str, Any]
) -> None:
    """422 unless ``item`` can go into the item ``container``: Homebox itself refuses no cycle."""
    if container.get("id") == item_id:
        raise HTTPException(status_code=422, detail=f"{_name(item)} can't go inside itself")
    inside = short_name(container.get("name") or "That item")
    if container.get("archived"):
        raise HTTPException(status_code=422, detail=f"{inside} is gone, so nothing can go inside it")
    if await _is_inside(client, token, container["id"], item_id):
        raise HTTPException(status_code=422, detail=f"{inside} is inside {_name(item)} already")


async def _with_destination[C: Move | MoveGone | Relocate | FromDraft](
    client: HomeboxClient, token: str, item: dict[str, Any], item_id: str, change: C, location_id: str
) -> C:
    """``change`` with the destination's name, read from Homebox (404 when it is missing). Only
    ``Move`` (and a ``Relocate`` that says ``container``) takes an item as the destination."""
    destination = await get_entity_or_404(client, token, location_id, "Location")
    if not is_location(destination):
        if isinstance(change, Move):
            await _check_container(client, token, item, item_id, destination)
        elif not getattr(change, "container", False):
            raise HTTPException(status_code=422, detail="That is not a location")
    return replace(change, location_name=destination.get("name") or "")


async def _check_undo_parent(client: HomeboxClient, token: str, item: dict[str, Any], item_id: str, undo: Undo) -> None:
    """409 when putting the item back where it was would now put it inside itself (its old
    container has been moved into it since)."""
    before = undo.snapshot.before.entity.get("parentId")
    if before and before != parent_ref(item).get("id") and await _is_inside(client, token, before, item_id):
        raise HTTPException(status_code=409, detail=f"That place is inside {_name(item)} now; nothing was undone")


async def change_item_state(
    client: HomeboxClient, token: str, item_id: str, change: StateChange, *, today: date
) -> StateChangeResponse:
    """Make one state change on the item: one GET-merge-PUT. 404 for a missing item, 409 when the
    change does not apply (Returned at home, an Undo after the item changed), 422 for bad input."""
    response, _ = await _change_and_read(client, token, item_id, change, today=today)
    return response


async def _change_and_read(
    client: HomeboxClient, token: str, item_id: str, change: StateChange, *, today: date
) -> tuple[StateChangeResponse, dict[str, Any]]:
    """``change_item_state``, with the item as it was read before the write."""
    item = await get_entity_or_404(client, token, item_id)
    if isinstance(change, Move | MoveGone | Relocate | FromDraft) and change.location_id:
        change = await _with_destination(client, token, item, item_id, change, change.location_id)
    if isinstance(change, Undo):
        await _check_undo_parent(client, token, item, item_id, change)
    write, message = _plan(item, change, today)
    before = _current(item, write)
    payload = entity_update_payload(item)
    payload.update(write.entity)
    payload["fields"] = merge_custom_fields(item.get("fields"), write.fields)
    logger.info(f"Item state change on {item_id}: {message}")
    updated = await client.update_item(token, item_id, payload)
    response = StateChangeResponse(
        message=message,
        undo=StateUndo(before=before, after=write),
        state=read_item_state(updated or item, today),
    )
    return response, item


async def move_with_contents(
    client: HomeboxClient, token: str, item_id: str, change: Move, index: SearchIndex, *, today: date
) -> MoveResponse:
    """Move, and count what went along inside the item (from the search index, no Homebox call).

    ``inside`` is 0 when nothing can be claimed: the item stayed where it was, the index doesn't
    hold every item yet, or the item has ``syncChildEntityLocations`` on, with which Homebox 0.26
    puts the contents in the new location instead of leaving them inside (0.27 leaves them).
    """
    response, item = await _change_and_read(client, token, item_id, change, today=today)
    moved = parent_ref(item).get("id") != change.location_id
    stays_inside = not item.get("syncChildEntityLocations")
    inside = index.count_inside(item_id) if moved and stays_inside and index.complete else 0
    return MoveResponse(**dict(response), inside=inside)


async def lend_with_borrowers(
    client: HomeboxClient, token: str, item_id: str, change: Lend, borrowers: Borrowers, *, today: date
) -> StateChangeResponse:
    """Lend through the Borrower list: the known spelling is written, the name is remembered once
    the loan was made. Every Lend goes through here (item page, chat, bulk actions)."""

    seed = lent_to_values(client, token)
    borrower = await borrowers.resolve(change.borrower, seed)
    result = await change_item_state(client, token, item_id, replace(change, borrower=borrower), today=today)
    await borrowers.record(borrower, seed)
    return result
