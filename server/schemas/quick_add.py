"""Request and response of the one-call item save (``POST /items/quick-add``, spec #42)."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator

from server.schemas.limits import LongText, Name, PurchaseFrom, ShortText
from server.services.asset_ids import normalize_asset_id


class QuickAddRequest(BaseModel):
    """The Quick-add draft, as one item to create. Only ``name`` and ``locationId`` are required."""

    model_config = ConfigDict(extra="forbid")

    name: Name = Field(min_length=1)
    location_id: str = Field(alias="locationId", min_length=1)
    quantity: int = Field(default=1, ge=1)
    description: LongText | None = None
    tag_ids: list[str] = Field(default_factory=list, alias="tagIds")
    asset_id: str | None = Field(default=None, alias="assetId")
    manufacturer: ShortText | None = None
    model_number: ShortText | None = Field(default=None, alias="modelNumber")
    serial_number: ShortText | None = Field(default=None, alias="serialNumber")
    purchase_price: float | None = Field(default=None, alias="purchasePrice")
    purchase_from: PurchaseFrom | None = Field(default=None, alias="purchaseFrom")
    notes: LongText | None = None
    barcode: str | None = None
    """Product barcode; stored in the ``Barcode`` custom field, normalised (GTIN-13 or EAN-8)."""
    custom_fields: dict[str, str] = Field(default_factory=dict, alias="customFields")
    """Custom field values by display name (the AI's, from Submit all); blank values are dropped."""
    move_tag_from: str | None = Field(default=None, alias="moveTagFrom")
    """Id of the entity that holds ``assetId`` now. Its asset ID is cleared first, then the item is made."""

    @field_validator("asset_id", mode="before")
    @classmethod
    def _normalize_asset_id(cls, value: str | None) -> str | None:
        return normalize_asset_id(value)


class MovedFrom(BaseModel):
    id: str
    name: str
    isLocation: bool


class QuickAddResponse(BaseModel):
    item: dict[str, Any]
    """The created item, as Homebox returns it after the field PUT."""
    movedFrom: MovedFrom | None = None
    """The old holder, when the asset ID was moved here."""
