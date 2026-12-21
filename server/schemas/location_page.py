"""``GET /api/locations/{id}/page`` (spec #43): one location with its tiles and items, from the Search index."""

from __future__ import annotations

from pydantic import BaseModel, Field

from server.schemas.item_state import ItemState
from server.schemas.items import ItemPathSegment, ItemTagRef
from server.schemas.location_overview import LocationPhoto
from server.schemas.search import SearchIndexStatus


class LocationPageHead(BaseModel):
    """The location: ``path`` is Rooms first, the location itself last."""

    id: str
    name: str
    description: str = ""
    path: list[ItemPathSegment]
    catchAll: bool = False


class LocationPageCounts(BaseModel):
    """Over everything inside (sub-locations too): items not gone, the lent ones of those, the gone ones."""

    items: int
    lent: int
    gone: int
    toFix: int = 0
    """Open item problems of everything inside (each problem counts 1; dismissed ones not)."""


class LocationPageTile(BaseModel):
    """A sub-location directly under the page's location: ``nestedCount`` items in it and below it."""

    id: str
    name: str
    nestedCount: int
    toFix: int = 0
    """Open item problems of everything in it and below it."""
    catchAll: bool = False
    photos: list[LocationPhoto] = Field(default_factory=list)


class LocationPageItem(BaseModel):
    """An item in the grid. ``subLocation``: the sub-location it is in, when it is not directly here."""

    id: str
    name: str
    imageId: str | None = None
    assetId: str | None = None
    state: ItemState
    subLocation: ItemPathSegment | None = None
    tags: list[ItemTagRef] = Field(default_factory=list)
    """For the bulk actions (Add tag, Remove tag): what the item carries."""
    locationId: str | None = None
    """The location the item is in itself (a bulk Move's skip estimate)."""
    parentId: str | None = None
    """What the item sits in directly: the location, or the container item (a merge moves only the first)."""
    problems: int = 0
    """The item's open problems (the grid cell's badge)."""


class LocationPageResponse(BaseModel):
    location: LocationPageHead
    counts: LocationPageCounts
    subLocations: list[LocationPageTile]
    items: list[LocationPageItem]
    status: SearchIndexStatus
