"""Product barcode responses (spec #39): items carrying a barcode, and the lookup."""

from __future__ import annotations

from pydantic import BaseModel

from .items import ItemPathSegment


class BarcodeMatch(BaseModel):
    """An item whose ``Barcode`` custom field holds the code, for a list row.

    ``thumbnailId`` is the primary photo's attachment id; ``path`` the item's location
    from the top-level room down (empty when it has none).
    """

    id: str
    name: str
    assetId: str | None = None
    thumbnailId: str | None = None
    archived: bool = False
    path: list[ItemPathSegment] = []


class BarcodeMatchesResponse(BaseModel):
    code: str
    """The code as matched: normalised to GTIN-13, or EAN-8."""
    items: list[BarcodeMatch]
