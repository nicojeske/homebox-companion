"""The item's state as the server returns it, and the item state service's change/undo shapes (spec #40)."""

from __future__ import annotations

from datetime import date
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class LoanState(BaseModel):
    """A loan: the item is Lent out while ``lentTo`` is non-empty. Dates are ``YYYY-MM-DD``."""

    lentTo: str
    lentSince: str | None = None
    dueBack: str | None = None
    overdue: bool = False
    """``dueBack`` is before today (the device's local date). The due day itself is not overdue."""
    dueToday: bool = False
    daysOverdue: int = 0


type GoneReason = Literal["Sold", "Given away", "Thrown away", "Lost"]
"""Why an item is Gone: the values of the ``Gone reason`` custom field."""


class GoneState(BaseModel):
    """Gone: the item is archived in Homebox. ``reason`` ``None`` = "reason not recorded" (archived in
    Homebox's UI); ``date`` is ``Gone date`` (``YYYY-MM-DD``). For Sold, ``buyer`` / ``price`` are
    Homebox's ``soldTo`` / ``soldPrice`` (``None`` when not given)."""

    reason: GoneReason | None = None
    date: str | None = None
    buyer: str | None = None
    price: float | None = None


class ItemState(BaseModel):
    """Where the item stands: at home, lent out (``loan``) or gone (``gone``). Archived wins over a loan."""

    status: Literal["home", "lent", "gone"] = "home"
    loan: LoanState | None = None
    gone: GoneState | None = None


class StateWrite(BaseModel):
    """What one state change writes, or what was there before it.

    ``fields``: custom fields by name, ``None`` = not there (cleared). ``entity``: keys of Homebox's
    ``EntityUpdate`` (``archived``, the sold fields, ``notes``, ``parentId``). Undo only takes the
    names the service may change (``UNDOABLE_FIELDS`` / ``UNDOABLE_ENTITY_KEYS`` in
    ``server/services/item_state.py``).
    """

    fields: dict[str, str | None] = Field(default_factory=dict)
    entity: dict[str, Any] = Field(default_factory=dict)


class StateUndo(BaseModel):
    """The snapshot a change returns: ``after`` is what it wrote, ``before`` what was there.

    Undo writes ``before`` back while the item still carries ``after`` (409 otherwise).
    """

    model_config = ConfigDict(extra="forbid")

    before: StateWrite
    after: StateWrite


class StateChangeResponse(BaseModel):
    """Every state endpoint's answer: the toast's words, the snapshot for its Undo, the new state."""

    message: str
    undo: StateUndo
    state: ItemState


class LendRequest(BaseModel):
    """``POST /items/{id}/state/lend``. Omitted ``lentSince``: kept for the same borrower, else today."""

    model_config = ConfigDict(extra="forbid")

    borrower: str
    lent_since: date | None = Field(default=None, alias="lentSince")
    due_back: date | None = Field(default=None, alias="dueBack")


class GoneRequest(BaseModel):
    """``POST /items/{id}/state/gone``. ``date`` omitted: today. Sold takes ``buyer`` and ``price``,
    Given away ``recipient``; every reason takes a ``note``. What a reason doesn't take is ignored."""

    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    reason: GoneReason
    gone_date: date | None = Field(default=None, alias="date")
    buyer: str | None = None
    price: float | None = Field(default=None, ge=0)
    recipient: str | None = None
    note: str | None = None


class MoveRequest(BaseModel):
    """``POST /items/{id}/state/move``: the destination location."""

    model_config = ConfigDict(extra="forbid")

    location_id: str = Field(alias="locationId")
