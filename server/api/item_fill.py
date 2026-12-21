"""``POST /items/{id}/fill-from-photos``: offer values for an item's empty fields (spec #40).

Reads the item's photos from Homebox and runs the vision analysis (configured model, field
preferences and prompt customisations apply). Returns suggestions only; it never writes.
"""

from __future__ import annotations

from typing import Annotated, Literal

from fastapi import APIRouter, Depends

from homebox_companion import HomeboxClient

from ..dependencies import VisionContext, get_client, get_vision_context, require_llm_configured
from ..schemas.photo_fill import PhotoFillResponse
from ..services.entity_writes import get_entity_or_404
from ..services.photo_fill import fill_from_photos

router = APIRouter()


@router.post("/items/{item_id}/fill-from-photos", response_model=PhotoFillResponse, response_model_by_alias=True)
async def fill_item_from_photos(
    item_id: str,
    ctx: Annotated[VisionContext, Depends(get_vision_context)],
    _api_key: Annotated[str, Depends(require_llm_configured)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    mode: Literal["empty", "replace"] = "empty",
) -> PhotoFillResponse:
    """Suggest values for the item's empty fields from its photos; ``mode=replace`` (Photo fix, spec #45)
    also returns replacements for filled Name, Manufacturer, Model and Description. Nothing is saved."""
    item = await get_entity_or_404(client, ctx.token, item_id)
    return await fill_from_photos(client, ctx.token, item, ctx, replace=mode == "replace")
