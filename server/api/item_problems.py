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
from server.services.item_problems import item_problems

from ..dependencies import get_client, get_search_index, get_token
from ..schemas.item_problems import ItemProblemsResponse

router = APIRouter()


@router.get("/items/{item_id}/problems")
async def get_item_problems(
    item_id: str,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    index: Annotated[SearchIndex, Depends(get_search_index)],
) -> ItemProblemsResponse:
    """The item's open Data-quality problems as hints: No photo, Not tagged, Vague name."""
    index.ensure_fresh(client, token)
    item = index.items.get(item_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Item not found")
    return ItemProblemsResponse(problems=item_problems(index, item))
