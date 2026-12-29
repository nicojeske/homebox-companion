"""The item's state as the server returns it, and the item state service's change/undo shapes (spec #40)."""

from __future__ import annotations

from datetime import date
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from server.schemas.limits import LongText, PurchaseFrom, ShortText
from server.services.asset_ids import normalize_asset_id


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


class MoveResponse(StateChangeResponse):
    """Move's answer: also what went along."""

    inside: int = 0
    """How many items are nested in the moved one, at any depth. 0 when that can't be said for sure
    (``move_with_contents`` in ``server/services/item_state.py``)."""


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


class AddQuantityRequest(BaseModel):
    """``POST /items/{id}/state/add-quantity``: how many more."""

    model_config = ConfigDict(extra="forbid")

    count: int = Field(ge=1)


class TagRequest(BaseModel):
    """``POST /items/{id}/state/add-tag`` and ``remove-tag``: the Tag."""

    model_config = ConfigDict(extra="forbid")

    tag_id: str = Field(alias="tagId")


class MergeTagsRequest(BaseModel):
    """``POST /items/{id}/state/merge-tags``: the Tag that stays and the Tags that go."""

    model_config = ConfigDict(extra="forbid")

    survivor_id: str = Field(alias="survivorId")
    merged_ids: list[str] = Field(alias="mergedIds", min_length=1)


class DraftValues(BaseModel):
    """The text values of a Quick-add draft that may fill an existing item's empty fields."""

    model_config = ConfigDict(extra="forbid")

    description: LongText | None = None
    manufacturer: ShortText | None = None
    model_number: ShortText | None = Field(default=None, alias="modelNumber")
    serial_number: ShortText | None = Field(default=None, alias="serialNumber")
    purchase_price: float | None = Field(default=None, alias="purchasePrice", ge=0)
    purchase_from: PurchaseFrom | None = Field(default=None, alias="purchaseFrom")
    notes: LongText | None = None


DRAFT_KEYS = tuple(field.alias or name for name, field in DraftValues.model_fields.items())
"""The ``EntityUpdate`` keys (wire names) ``FromDraft`` fills when they are empty on the item."""


class FromDraftRequest(BaseModel):
    """``POST /items/{id}/state/from-draft``: what Update this item applies. Nothing is overwritten:
    ``values`` and ``barcode`` fill empty fields, ``assetId`` goes on an item that is not Tagged,
    ``locationId`` moves it (a lent item is returned, a gone item comes back)."""

    model_config = ConfigDict(extra="forbid")

    values: DraftValues = Field(default_factory=DraftValues)
    asset_id: str | None = Field(default=None, alias="assetId")
    barcode: str | None = None
    location_id: str | None = Field(default=None, alias="locationId")

    @field_validator("asset_id", mode="before")
    @classmethod
    def _normalize_asset_id(cls, value: str | None) -> str | None:
        return normalize_asset_id(value)
