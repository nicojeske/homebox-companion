"""``/api/cleanup`` request and response models (spec #45, ticket #147)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from server.services.asset_ids import AUTOMATIC_ZONE_START, asset_id_number, normalize_asset_id
from server.services.dismissals import Dismissal, dismissal
from server.services.item_problems import ItemProblem

GroupKind = Literal["duplicate", "location", "messy_tag", "shared_asset_id"]
"""The desk kinds that are lists of groups (the keys of ``Cleanup``'s groups); a new one is added here."""


class RoomCountModel(BaseModel):
    id: str
    """A Room's location id, or ``"none"`` for items whose location reaches no Room (listed last)."""
    name: str
    count: int


class CleanupOverview(BaseModel):
    """``counts`` and ``rooms`` per kind (each item problem counts 1); ``total`` is their sum.
    ``dismissed`` is the number of dismissals in effect, never scoped. ``building``: the index is
    still being built, so counts may grow."""

    counts: dict[str, int]
    total: int
    rooms: dict[str, list[RoomCountModel]]
    dismissed: int
    building: bool


class RoomRef(BaseModel):
    id: str
    name: str


class ProblemRowModel(BaseModel):
    """One item with one open problem. ``reason`` is set for Vague name: its text ("generic word",
    "shared with 3 items"), ``reasonKind`` its code (``placeholder``, ``generic_word``, ``shared``,
    ``one_word``) and ``sharedWith`` the number of other items with the name."""

    kind: ItemProblem
    itemId: str
    name: str
    imageId: str | None
    assetId: str
    path: list[str]
    room: RoomRef | None
    reason: str | None = None
    reasonKind: str | None = None
    sharedWith: int = 0


class ProblemRows(BaseModel):
    rows: list[ProblemRowModel]


class MemberModel(BaseModel):
    """One item of a group (a row without a problem)."""

    itemId: str
    name: str
    imageId: str | None
    assetId: str
    path: list[str]
    room: RoomRef | None
    isLocation: bool = False
    """Shared asset ID: the holder is a location (``itemId`` is the location id)."""
    gone: bool = False


class PlaceModel(BaseModel):
    """One location of a Messy locations group: ``path`` names, Rooms first, itself last;
    ``itemCount`` the items in it and below it (gone ones not), ``goneCount`` the gone ones,
    ``subCount`` the locations directly under it."""

    id: str
    name: str
    path: list[str]
    itemCount: int
    goneCount: int
    subCount: int = 0


class TagMemberModel(BaseModel):
    """One Tag of a Messy tags set and how many items carry it (Gone ones included)."""

    tagId: str
    name: str
    itemCount: int


class GroupModel(BaseModel):
    """One open group of a desk kind. ``id`` is the route subject; ``members`` (items), ``places``
    (locations) or ``tags`` (Messy tags) are in list order; ``reasons`` say why they are linked
    (Likely duplicate: ``barcode``, ``serial``, ``name``; Messy locations: ``name`` for a set,
    ``empty``; Messy tags: ``name`` for a set, ``unused`` for one Unused tag)."""

    kind: str
    id: str
    members: list[MemberModel]
    reasons: list[str]
    places: list[PlaceModel] = []
    tags: list[TagMemberModel] = []


class GroupList(BaseModel):
    groups: list[GroupModel]


class SharedAssetIdRequest(BaseModel):
    """Fix a Shared asset ID: ``carrierId`` keeps the number (Tag is on this one), ``None`` clears every
    holder (On none of them)."""

    model_config = ConfigDict(extra="forbid")

    assetId: str
    carrierId: str | None = None

    @field_validator("assetId", mode="before")
    @classmethod
    def _tag_number(cls, value: str) -> str:
        normalized = normalize_asset_id(value)
        number = asset_id_number(normalized) if normalized else 0
        if normalized is None or not 0 < number < AUTOMATIC_ZONE_START:
            raise ValueError("A tag number (000-001 to 998-999) is required")
        return normalized


class ClearedHolder(BaseModel):
    """A holder whose number was cleared; ``assetId`` (a number) is what to put back."""

    id: str
    name: str
    isLocation: bool
    assetId: int


class SharedAssetIdResult(BaseModel):
    assetId: str
    cleared: list[ClearedHolder]


class PutBack(BaseModel):
    id: str
    assetId: int = Field(gt=0, lt=AUTOMATIC_ZONE_START)


class SharedAssetIdRestore(BaseModel):
    model_config = ConfigDict(extra="forbid")

    restore: list[PutBack]


class DismissalModel(BaseModel):
    """A Dismissal: its ``kind``, the ``subject`` ids (a pair is sorted by the server), and for
    Vague name the ``note`` (the name key it holds for; the server sets it on POST)."""

    kind: str
    subject: list[str]
    note: str = ""

    @model_validator(mode="after")
    def _valid(self) -> DismissalModel:
        dismissal(self.kind, *self.subject)  # ValueError -> 422
        return self

    def to_entry(self) -> Dismissal:
        return dismissal(self.kind, *self.subject, note=self.note)

    @classmethod
    def of(cls, entry: Dismissal) -> DismissalModel:
        return cls(kind=entry.kind, subject=list(entry.subject), note=entry.note)


class DismissalList(BaseModel):
    """The body of POST and DELETE ``/cleanup/dismissals`` (one call for a bulk Dismiss or its Undo)
    and the answer of GET."""

    dismissals: list[DismissalModel]


class DismissalNames(DismissalList):
    """The answer of GET ``/cleanup/dismissals``: the dismissals and, in ``names``, the name of every
    item, location and Tag they mention (by id; an id that is gone has none), so the dismissed list
    needs no request per row."""

    names: dict[str, str] = {}


class DismissalCount(BaseModel):
    """The number of dismissals in effect after a change."""

    count: int


KeepStep = Literal["attachments", "asset_ids", "write", "children", "delete"]
"""The steps of a duplicate keep, in the order they run (``server/services/duplicate_keep.py``)."""


class KeepMove(BaseModel):
    """A value that goes onto the kept item (a fill or a take of the Keep summary's plan).

    ``key`` is the plan's: ``name``, ``location``, ``manufacturer``, ``modelNumber``,
    ``serialNumber``, ``description``, ``notes``, ``loan`` or ``field:<custom field name>``. ``raw``
    is the location's parent id (``location``) or the three loan fields by name (``loan``);
    ``value`` is the new text for the others.
    """

    key: str
    value: str = ""
    raw: str | dict[str, str] | None = None


class KeepAttachment(BaseModel):
    """One attachment of a deleted item to copy onto the kept one."""

    fromId: str
    attachmentId: str


class KeepRequest(BaseModel):
    """``POST /cleanup/duplicates/keep``: the Keep summary's plan, plus what a Retry already did.

    ``done`` names the steps that finished before (they are not run again); ``copied`` the
    attachment ids already copied by a failed ``attachments`` step (the copy resumes after them).
    ``assetId`` is the number that ends up on the kept item (``None``: leave it alone).
    """

    keptId: str
    deleteIds: list[str]
    fills: list[KeepMove] = []
    takes: list[KeepMove] = []
    addTagIds: list[str] = []
    attachments: list[KeepAttachment] = []
    assetId: str | None = None
    done: list[KeepStep] = []
    copied: list[str] = []

    @model_validator(mode="after")
    def _valid(self) -> KeepRequest:
        if not self.deleteIds:
            raise ValueError("Nothing to delete")
        if self.keptId in self.deleteIds:
            raise ValueError("The kept item cannot be deleted")
        stray = {a.fromId for a in self.attachments} - set(self.deleteIds)
        if stray:
            raise ValueError("Attachments come from the items that are deleted")
        return self


class KeepStepResult(BaseModel):
    """What one step did: ``done`` (now or before), ``failed`` (``detail`` says why) or ``skipped``
    (an earlier step failed). ``copied`` (``attachments``) lists every attachment id copied so far."""

    step: KeepStep
    status: Literal["done", "failed", "skipped"]
    detail: str = ""
    copied: list[str] = []


class KeepResponse(BaseModel):
    """Every step's result, in order. ``ok``: all five are done and the others are deleted."""

    ok: bool
    steps: list[KeepStepResult]
