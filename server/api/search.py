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
from homebox_companion.search import IndexStatus, SearchIndex, SearchQuery, search
from homebox_companion.search import SearchHit as IndexHit
from server.services.item_state import read_item_state

from ..dependencies import get_client, get_local_date, get_search_index, get_token
from ..schemas.items import ItemPathSegment, ItemTagRef
from ..schemas.search import SearchHit, SearchIndexStatus, SearchResponse, SnippetPart

router = APIRouter()


def _status(status: IndexStatus) -> SearchIndexStatus:
    return SearchIndexStatus(
        building=status.building,
        refreshing=status.refreshing,
        indexed=status.indexed,
        total=status.total,
        updated_at=status.updated_at,
    )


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
    today: Annotated[date, Depends(get_local_date)],
    q: str = "",
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> SearchResponse:
    """Search the index: a typed query answers ranked, typo-tolerant hits (with a match line and
    Did you mean); an empty one lists Recently added, newest first."""
    index.ensure_fresh(client, token)
    result = search(index, SearchQuery(q=q, offset=offset, limit=limit))
    return SearchResponse(
        hits=[_hit(index, hit, today) for hit in result.hits],
        total=result.total,
        offset=offset,
        limit=limit,
        status=_status(index.status),
        did_you_mean=result.did_you_mean,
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
