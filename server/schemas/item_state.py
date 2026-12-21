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


class ItemState(BaseModel):
    """Where the item stands. #90 adds ``"gone"`` and a ``gone`` block (archived wins over a loan)."""

    status: Literal["home", "lent"] = "home"
    loan: LoanState | None = None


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
