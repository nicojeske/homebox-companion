"""Search through the companion's own index (ADR 0001, spec #41).

The index is the requesting user's group's (``get_search_index``). A request on an index that is
stale (never built, or loaded from a snapshot at startup) starts a refresh in the background and
answers at once from what the index holds.
"""

from __future__ import annotations

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Query

from homebox_companion import HomeboxClient
from homebox_companion.search import IndexStatus, LocationEntry, SearchIndex, SearchQuery, search
from homebox_companion.search import SearchHit as IndexHit
from homebox_companion.search.counts import LoanRef, counts
from homebox_companion.search.query import StateFilter, TagMode
from server.services.item_state import read_item_state

from ..dependencies import get_client, get_local_date, get_search_index, get_token
from ..schemas.items import ItemPathSegment, ItemTagRef
from ..schemas.search import (
    SearchCountsResponse,
    SearchHit,
    SearchIndexStatus,
    SearchLoanRef,
    SearchPlace,
    SearchResponse,
    SnippetPart,
)

router = APIRouter()


def _status(status: IndexStatus) -> SearchIndexStatus:
    return SearchIndexStatus(
        building=status.building,
        refreshing=status.refreshing,
        indexed=status.indexed,
        total=status.total,
        updated_at=status.updated_at,
    )


def _place(entry: LocationEntry) -> SearchPlace:
    return SearchPlace(
        id=entry.location.id,
        name=entry.location.name,
        path=[ItemPathSegment(id=location.id, name=location.name) for location in entry.path],
        itemCount=entry.item_count,
    )


def get_search_today(
    local_date: Annotated[date, Depends(get_local_date)],
    today: Annotated[date | None, Query(description="The device's date, YYYY-MM-DD")] = None,
) -> date:
    """Today on the device: the ``today=YYYY-MM-DD`` parameter (shared with ``/search/counts``),
    else the ``X-Local-Date`` header, else the server's date."""
    return today or local_date


def _hit(index: SearchIndex, hit: IndexHit, today: date) -> SearchHit:
    item = hit.item
    tags = [ItemTagRef(id=tag_id, name=index.tags[tag_id]) for tag_id in item.tag_ids if tag_id in index.tags]
    return SearchHit(
        id=item.id,
        name=item.name,
        assetId=item.asset_id or None,
        quantity=item.quantity,
        thumbnailId=item.image_id,
        path=[ItemPathSegment(id=location.id, name=location.name) for location in index.path(item)],
        tags=tags,
        state=read_item_state(item.as_homebox(), today),
        createdAt=item.created_at,
        updatedAt=item.updated_at,
        matchField=hit.match_field,
        matchLabel=hit.match_label,
        snippet=[SnippetPart(text=part.text, match=part.match) for part in hit.snippet],
    )


@router.get("/search")
async def search_items(
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    index: Annotated[SearchIndex, Depends(get_search_index)],
    today: Annotated[date, Depends(get_search_today)],
    q: str = "",
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    tags: Annotated[list[str] | None, Query(description="Tag ids; repeat the parameter")] = None,
    tag_mode: TagMode = "all",
    location: Annotated[str | None, Query(description="Location id; nested locations count")] = None,
    state: StateFilter = "any",
) -> SearchResponse:
    """Search the index: a typed query answers ranked, typo-tolerant hits (with a match line and
    Did you mean, Places, and Maybe you meant when it has fewer than 5 hits); an empty one lists
    Recently added, newest first, or with a filter set A-Z (``state=lent``: overdue first;
    ``state=gone``: newest Gone date first). Filters also narrow a typed query and Maybe you meant."""
    index.ensure_fresh(client, token)
    result = search(
        index,
        SearchQuery(
            q=q,
            offset=offset,
            limit=limit,
            tags=tuple(tags or ()),
            tag_mode=tag_mode,
            location=location or None,
            state=state,
            today=today,
        ),
    )
    return SearchResponse(
        hits=[_hit(index, hit, today) for hit in result.hits],
        total=result.total,
        offset=offset,
        limit=limit,
        status=_status(index.status),
        did_you_mean=result.did_you_mean,
        places=[_place(entry) for entry in result.places],
        maybe_meant=[_hit(index, hit, today) for hit in result.maybe_meant],
    )


@router.post("/search/refresh")
async def refresh_search_index(
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    index: Annotated[SearchIndex, Depends(get_search_index)],
) -> SearchIndexStatus:
    """Start a refresh (or join the running one) and answer with the index status at once."""
    index.refresh(client, token)
    return _status(index.status)


def _loan_ref(ref: LoanRef | None) -> SearchLoanRef | None:
    if ref is None:
        return None
    return SearchLoanRef(
        id=ref.item.id, name=ref.item.name, lentTo=ref.borrower, dueBack=ref.due_back, daysOverdue=ref.days_overdue
    )


@router.get("/search/counts")
async def search_counts(
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    index: Annotated[SearchIndex, Depends(get_search_index)],
    today: Annotated[date, Depends(get_search_today)],
) -> SearchCountsResponse:
    """How many items are lent out, overdue (by ``today=YYYY-MM-DD``, the device's date) and gone,
    with the most overdue loan and the next one due, for the nav entries and Home's Lent out card."""
    index.ensure_fresh(client, token)
    found = counts(index, today)
    return SearchCountsResponse(
        lent=found.lent,
        overdue=found.overdue,
        gone=found.gone,
        firstOverdue=_loan_ref(found.first_overdue),
        nextDue=_loan_ref(found.next_due),
    )
