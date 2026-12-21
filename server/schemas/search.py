"""``GET /api/search`` and ``POST /api/search/refresh`` (spec #41, API)."""

from __future__ import annotations

from pydantic import BaseModel, Field

from server.schemas.item_state import ItemState
from server.schemas.items import ItemPathSegment, ItemTagRef


class SearchIndexStatus(BaseModel):
    """Where the search index stands. ``building``: the first build runs, results come from what
    is indexed so far ("Indexing ``indexed`` of ``total`` items…"). ``refreshing``: any refresh
    runs. ``updated_at``: when the last refresh finished (ISO 8601, UTC), ``None`` before it."""

    building: bool
    refreshing: bool
    indexed: int
    total: int
    updated_at: str | None


class SearchHit(BaseModel):
    """One item in the results: a drawer list row. ``path``: Rooms first, the item's own location
    last; ``thumbnailId``: the primary photo's attachment id; ``matchField``: the field the best
    match came from (``None`` for an empty query)."""

    id: str
    name: str
    assetId: str | None = None
    quantity: int
    thumbnailId: str | None = None
    path: list[ItemPathSegment] = Field(default_factory=list)
    tags: list[ItemTagRef] = Field(default_factory=list)
    state: ItemState
    createdAt: str
    updatedAt: str
    matchField: str | None = None


class SearchResponse(BaseModel):
    """A page of hits (``offset``, ``limit``), the ``total`` across every page, and the index status."""

    hits: list[SearchHit]
    total: int
    offset: int
    limit: int
    status: SearchIndexStatus
