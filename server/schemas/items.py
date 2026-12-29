"""Item-related request/response schemas."""

from pydantic import AliasChoices, BaseModel, ConfigDict, Field, field_validator, model_validator

from server.schemas.item_state import ItemState
from server.schemas.limits import LongText, Name, PurchaseFrom, ShortText
from server.services.asset_ids import normalize_asset_id

# Item fields that cannot be cleared via explicit null — Homebox requires them to always
# have a value. Sending {"name": null} is a client bug and should 422, not silently no-op
# or blank the field.
_NOT_CLEARABLE_FIELDS = ("name", "quantity", "insured", "archived")


class AttachmentUpdateRequest(BaseModel):
    """Body for PUT /api/items/{item_id}/attachments/{attachment_id}.

    Homebox's attachment PUT requires the full {title, type, primary} body
    (confirmed live — a partial body 500s), so an omitted `title` is filled in
    from the attachment's current title before calling the Homebox client.
    """

    model_config = ConfigDict(extra="forbid")

    primary: bool
    title: str | None = None


class ItemQrLookupResponse(BaseModel):
    """Simple item details for QR code lookups (Move Items feature).

    Renamed from ``ItemDetailResponse`` (M2) to free that name for the richer
    full-item response returned by ``GET /api/items/{item_id}``.
    """

    id: str
    name: str
    assetId: str | None
    thumbnailId: str | None
    locationId: str | None
    locationName: str | None


class ItemUpdateRequest(BaseModel):
    """Partial update payload for ``PUT /api/items/{item_id}``.

    All fields are optional; an absent key preserves the item's current value,
    while an explicit ``null`` clears it (where clearing is meaningful — see
    ``_NOT_CLEARABLE_FIELDS``). Presence is read via ``model_fields_set`` /
    ``exclude_unset=True``, not by comparing against a sentinel.

    ``locationId`` is accepted as a legacy alias for ``parentId`` — both spellings
    map to the same single field, so there is only ever one value in the outbound
    payload. Sending both keys at once is rejected by ``extra="forbid"`` (Homebox's
    ``AliasChoices`` resolution only consumes one of the two, leaving the other as
    an unrecognized field).
    """

    model_config = ConfigDict(extra="forbid")

    name: Name | None = None
    quantity: int | None = None
    description: LongText | None = None
    asset_id: str | None = Field(default=None, alias="assetId")
    parent_id: str | None = Field(
        default=None,
        alias="parentId",
        validation_alias=AliasChoices("parentId", "locationId"),
    )
    tag_ids: list[str] | None = Field(default=None, alias="tagIds")
    manufacturer: ShortText | None = None
    model_number: ShortText | None = Field(default=None, alias="modelNumber")
    serial_number: ShortText | None = Field(default=None, alias="serialNumber")
    purchase_price: float | None = Field(default=None, alias="purchasePrice")
    purchase_from: PurchaseFrom | None = Field(default=None, alias="purchaseFrom")
    notes: LongText | None = None
    insured: bool | None = None
    archived: bool | None = None
    # Custom fields keyed by display name. A null (or empty-string) value removes
    # that field; a name with no baseline match is appended as a new text field.
    fields: dict[str, str | None] | None = None

    @field_validator("asset_id", mode="before")
    @classmethod
    def _normalize_asset_id(cls, value: str | None) -> str | None:
        return normalize_asset_id(value)

    @model_validator(mode="after")
    def _reject_null_on_non_clearable_fields(self) -> ItemUpdateRequest:
        for field_name in _NOT_CLEARABLE_FIELDS:
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                raise ValueError(f"'{field_name}' cannot be cleared (explicit null is not allowed)")
        return self


class ItemTagRef(BaseModel):
    """Minimal tag reference embedded in a search result."""

    id: str
    name: str


class ItemParentRef(BaseModel):
    """The item's parent (a location, or another item), with a flag for which."""

    id: str
    name: str
    isLocation: bool = True


class ItemFieldValue(BaseModel):
    """A custom field value on an item."""

    name: str
    type: str
    textValue: str | None = None


class ItemAttachmentRef(BaseModel):
    """An attachment (image/document) on an item, for the detail-page gallery."""

    id: str
    title: str
    type: str
    primary: bool = False
    mimeType: str | None = None
    createdAt: str | None = None
    hasThumbnail: bool = False
    """Homebox has made the photo's thumbnail; a photo is not safe to delete before (docs/homebox-api.md)."""


class ItemPathSegment(BaseModel):
    """One ancestor location in the item's breadcrumb path."""

    id: str
    name: str


class ItemContent(BaseModel):
    """One item directly inside a container item."""

    id: str
    name: str
    quantity: int
    thumbnailId: str | None = None


class ItemContentsResponse(BaseModel):
    """What is inside an item, by name (`GET /api/items/{item_id}/contents`). ``complete``: the
    search index holds every item, so an empty list means nothing is inside."""

    items: list[ItemContent]
    complete: bool


class ItemDetailResponse(BaseModel):
    """Full item projection for the detail/edit page (`GET /api/items/{item_id}`).

    Deferred from M1 — nothing consumed it until this page existed. A superset
    of a search hit: adds extended fields, custom fields, attachments,
    insured/archived flags, and a breadcrumb path.
    """

    id: str
    name: str
    description: str | None = None
    quantity: int = 1
    assetId: str | None = None
    insured: bool = False
    archived: bool = False
    manufacturer: str | None = None
    modelNumber: str | None = None
    serialNumber: str | None = None
    purchasePrice: float | None = None
    purchaseFrom: str | None = None
    notes: str | None = None
    parent: ItemParentRef | None = None
    tags: list[ItemTagRef] = []
    fields: list[ItemFieldValue] = []
    attachments: list[ItemAttachmentRef] = []
    thumbnailId: str | None = None
    path: list[ItemPathSegment] = []
    createdAt: str | None = None
    updatedAt: str | None = None
    state: ItemState = ItemState()
    """Lent out (and later Gone), read from the state fields for the device's date (spec #40)."""
