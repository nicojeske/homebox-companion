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


class SnippetPart(BaseModel):
    """A piece of a match line's text; ``match`` pieces are what the query matched (highlight them)."""

    text: str
    match: bool


class SearchHit(BaseModel):
    """One item in the results: a drawer list row. ``path``: Rooms first, the item's own location
    last; ``thumbnailId``: the primary photo's attachment id.

    The match line (``None`` / empty for an empty query): ``matchField`` is the kind of field the
    best match came from (``name``, ``asset_id``, ``tags``, ``manufacturer``, ``model``,
    ``barcode``, ``serial``, ``location``, ``description``, ``notes``, or ``field`` for another
    custom field), ``matchLabel`` how to name it ("Serial", "Notes", "Tag", a custom field's own
    name), ``snippet`` that field's text around the match, one line, "…" where text was left out."""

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
    matchLabel: str | None = None
    snippet: list[SnippetPart] = Field(default_factory=list)


class SearchPlace(BaseModel):
    """A location whose name matches the typed query: ``path`` Rooms first, the place itself last;
    ``itemCount`` the items in it and below it (gone ones not)."""

    id: str
    name: str
    path: list[ItemPathSegment] = Field(default_factory=list)
    itemCount: int


class SearchResponse(BaseModel):
    """A page of hits (``offset``, ``limit``), the ``total`` across every page, and the index
    status. ``did_you_mean``: the query with misspelt words corrected ("Did you mean: drill?").
    ``places``: up to 3 locations whose name matches the typed query (empty for an empty one), best first.
    A hit's loan is ``state.loan`` (``lentTo``, ``lentSince``, ``dueBack``, ``overdue``, ``dueToday``,
    ``daysOverdue``); a gone hit's date is ``state.gone.date``.
    ``maybe_meant``: up to 5 items found by meaning when a typed query has fewer than 5 hits (none
    of them a hit, the filters applied), in the hit shape without a match line; empty when
    semantic search is off (``GET /api/config`` ``search_semantic`` says why)."""

    hits: list[SearchHit]
    total: int
    offset: int
    limit: int
    status: SearchIndexStatus
    did_you_mean: str | None = None
    places: list[SearchPlace] = Field(default_factory=list)
    maybe_meant: list[SearchHit] = Field(default_factory=list)


class SearchLoanRef(BaseModel):
    """An item on loan, as Home's Lent out card names it."""

    id: str
    name: str
    lentTo: str
    dueBack: str | None = None
    daysOverdue: int = 0


class SearchCountsResponse(BaseModel):
    """``GET /api/search/counts``: ``lent`` (not gone), ``overdue`` (by the device's date) and ``gone``
    counts; ``firstOverdue`` the most overdue loan, ``nextDue`` the loan due soonest that is not
    overdue (due today counts), either ``None`` when there is none."""

    lent: int
    overdue: int
    gone: int
    firstOverdue: SearchLoanRef | None = None
    nextDue: SearchLoanRef | None = None
