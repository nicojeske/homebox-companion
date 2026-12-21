"""Response of ``POST /items/{id}/fill-from-photos`` (spec #40, Fill empty fields from photos)."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field


class PhotoFillSuggestions(BaseModel):
    """Values the AI read from the item's photos, only for fields the item has empty.

    Every field is ``None`` (or empty for ``tags``) when there is nothing to offer for it.
    Nothing here has been written to Homebox.
    """

    model_config = ConfigDict(populate_by_name=True)

    description: str | None = None
    manufacturer: str | None = None
    model_number: str | None = Field(default=None, alias="modelNumber")
    serial_number: str | None = Field(default=None, alias="serialNumber")
    purchase_price: float | None = Field(default=None, alias="purchasePrice")
    purchase_from: str | None = Field(default=None, alias="purchaseFrom")
    notes: str | None = None
    tags: list[str] = Field(default_factory=list)
    """Tag names: existing Tags the AI picked, then new names it suggests."""


class PhotoFillReplacements(BaseModel):
    """Photo fix (spec #45): the AI's value for a filled field, only where it differs from the item's.

    Differs ignores case and spaces. ``None`` means keep the current value. Nothing here has been
    written to Homebox.
    """

    model_config = ConfigDict(populate_by_name=True)

    name: str | None = None
    manufacturer: str | None = None
    model_number: str | None = Field(default=None, alias="modelNumber")
    description: str | None = None


class PhotoFillResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    photo_count: int = Field(alias="photoCount")
    """How many photos the AI looked at (capped)."""
    suggestions: PhotoFillSuggestions
    replacements: PhotoFillReplacements = Field(default_factory=PhotoFillReplacements)
    """Only filled in replace mode (``?mode=replace``)."""
