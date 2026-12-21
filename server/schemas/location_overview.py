"""``GET /api/locations/overview`` (spec #43): every location with the Search index's facts."""

from __future__ import annotations

from pydantic import BaseModel, Field

from server.schemas.items import ItemPathSegment
from server.schemas.search import SearchIndexStatus


class LocationPhoto(BaseModel):
    """A photo from inside a location: a thumbnail is ``/items/{itemId}/attachments/{imageId}``."""

    itemId: str
    imageId: str


class LocationOverviewEntry(BaseModel):
    """One location. ``path``: Rooms first, the location itself last. ``itemCount``: items in it and
    below it, ``lentCount`` the lent ones of those (gone items in neither), ``directCount`` the items
    directly in it. ``catchAll``: flagged as a Catch-all location. ``photos``: up to four, newest first,
    for a Room (a top-level location) only."""

    id: str
    name: str
    parentId: str | None
    path: list[ItemPathSegment]
    itemCount: int
    lentCount: int
    directCount: int
    catchAll: bool = False
    photos: list[LocationPhoto] = Field(default_factory=list)


class LocationOverviewResponse(BaseModel):
    """Every location, A-Z by name within each parent, and the index status."""

    locations: list[LocationOverviewEntry]
    status: SearchIndexStatus
