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
from server.services.cleanup import Cleanup
from server.services.item_problems import catch_all_place

from ..dependencies import get_catch_all, get_cleanup, get_client, get_search_index, get_token
from ..schemas.item_problems import (
    CatchAllPlace,
    ItemProblemKind,
    ItemProblemsResponse,
    SharedAssetIdModel,
    VagueReasonModel,
)

router = APIRouter()


@router.get("/items/{item_id}/problems")
async def get_item_problems(
    item_id: str,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    index: Annotated[SearchIndex, Depends(get_search_index)],
    store: Annotated[CatchAllLocations, Depends(get_catch_all)],
    cleanup: Annotated[Cleanup, Depends(get_cleanup)],
) -> ItemProblemsResponse:
    """The item's open Data-quality problems as hints (dismissed ones apart)."""
    index.ensure_fresh(client, token)
    item = index.items.get(item_id)
    state = await cleanup.item(index, item_id)
    if item is None or state is None:
        raise HTTPException(status_code=404, detail="Item not found")
    problems: list[ItemProblemKind] = [finding.kind for finding in state.open]
    dismissed: list[ItemProblemKind] = [*state.dismissed]
    if state.shared_asset_id:
        problems.append("shared_asset_id")
    if state.shared_dismissed:
        dismissed.append("shared_asset_id")
    place = catch_all_place(index, item, await flagged_in(store, index)) if "catch_all" in problems else None
    reason = next((finding.reason for finding in state.open if finding.reason), None)
    return ItemProblemsResponse(
        problems=problems,
        catchAll=CatchAllPlace(id=place.id, name=place.name) if place else None,
        dismissed=dismissed,
        vagueReason=VagueReasonModel(kind=reason.kind, text=reason.text, sharedWith=reason.shared_with)
        if reason
        else None,
        duplicateGroup=list(state.duplicate_group),
        sharedAssetId=SharedAssetIdModel(assetId=state.shared_asset_id, count=state.shared_with)
        if state.shared_asset_id
        else None,
    )
