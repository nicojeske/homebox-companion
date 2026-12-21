"""Item problems check (spec #42, Quick-add; ticket #106): ``GET /items/{item_id}/problems``.

Answered from the requesting group's search index (a stale index starts a refresh in the
background), which write-through keeps current after Quick-add saves. The rules live in
``server.services.item_problems``.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException

from homebox_companion import HomeboxClient
from homebox_companion.search import SearchIndex
from server.services.catch_all import CatchAllLocations, flagged_in
from server.services.item_problems import catch_all_place, item_problems

from ..dependencies import get_catch_all, get_client, get_search_index, get_token
from ..schemas.item_problems import CatchAllPlace, ItemProblemsResponse

router = APIRouter()


@router.get("/items/{item_id}/problems")
async def get_item_problems(
    item_id: str,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    index: Annotated[SearchIndex, Depends(get_search_index)],
    store: Annotated[CatchAllLocations, Depends(get_catch_all)],
) -> ItemProblemsResponse:
    """The item's open Data-quality problems as hints: No photo, Not tagged, Vague name, Catch-all location."""
    index.ensure_fresh(client, token)
    item = index.items.get(item_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Item not found")
    flagged = await flagged_in(store, index)
    problems = item_problems(index, item, flagged)
    place = catch_all_place(index, item, flagged) if "catch_all" in problems else None
    return ItemProblemsResponse(
        problems=problems, catchAll=CatchAllPlace(id=place.id, name=place.name) if place else None
    )
