"""Write an item's Asset ID, and undo that write (spec #39, Tag an existing item).

- ``POST /items/{id}/asset-id``: put a tag number on an item. The same refusal rule as item
  update (automatic zone, already held), a GET-merge-PUT so no other field is lost, and the
  answer carries the item's previous Asset ID as a number (and who else held it, when it was
  shared) so the caller can offer Undo.
- ``POST /items/{id}/asset-id/restore``: put that previous number back. It is its own route
  because the previous Asset ID of a not-Tagged item is usually in the automatic zone, which
  the ordinary update refuses. Restoring only happens while the item still carries the number
  the write put there; a previous tag number someone new has taken since is refused.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from loguru import logger
from pydantic import BaseModel, ConfigDict, Field, field_validator

from homebox_companion import HomeboxClient
from server.services.asset_id_reader import AssetIdReader
from server.services.asset_id_refusal import check_asset_id, restore_refusal, shared_with
from server.services.asset_ids import asset_id_number, normalize_asset_id, stored_asset_id
from server.services.entity_writes import get_entity_or_404, put_asset_id, require_unchanged

from ..dependencies import get_asset_id_reader, get_client, get_token

router = APIRouter()


class PutAssetIdRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    asset_id: str = Field(alias="assetId")

    @field_validator("asset_id", mode="before")
    @classmethod
    def _normalize(cls, value: str) -> str:
        normalized = normalize_asset_id(value)
        if normalized is None or asset_id_number(normalized) <= 0:
            raise ValueError("An Asset ID is required")
        return normalized


class PutAssetIdResponse(BaseModel):
    assetId: str
    previousAssetId: int
    """The Asset ID the item carried before, as a number (0 = none), for ``restore``."""
    previousSharedWith: list[str]
    """Who else held the previous number then (a shared Asset ID), for ``restore``."""


class RestoreAssetIdRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    asset_id: str = Field(alias="assetId")
    """The Asset ID the write put on the item; restoring only happens while it is still there."""
    previous_asset_id: int = Field(alias="previousAssetId", ge=0)
    previous_shared_with: list[str] = Field(default_factory=list, alias="previousSharedWith")


@router.post("/items/{item_id}/asset-id")
async def put_item_asset_id(
    item_id: str,
    request: PutAssetIdRequest,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    asset_ids: Annotated[AssetIdReader, Depends(get_asset_id_reader)],
) -> PutAssetIdResponse:
    """Put an Asset ID on an item, keeping every other field."""
    full_item = await get_entity_or_404(client, token, item_id)
    refusal = await check_asset_id(asset_ids, token, request.asset_id, exclude_id=item_id)
    if refusal:
        raise HTTPException(status_code=422, detail=refusal.message)
    previous = stored_asset_id(full_item.get("assetId"))
    shared = await shared_with(asset_ids, token, previous, item_id=item_id)
    logger.info(f"Putting Asset ID {request.asset_id} on item {item_id} (was {previous})")
    await put_asset_id(client, token, full_item, asset_id_number(request.asset_id))
    return PutAssetIdResponse(assetId=request.asset_id, previousAssetId=previous, previousSharedWith=shared)


@router.post("/items/{item_id}/asset-id/restore")
async def restore_item_asset_id(
    item_id: str,
    request: RestoreAssetIdRequest,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    asset_ids: Annotated[AssetIdReader, Depends(get_asset_id_reader)],
) -> dict[str, str]:
    """Undo ``put_item_asset_id``: put the previous Asset ID back (409 if that cannot be done)."""
    full_item = await get_entity_or_404(client, token, item_id)
    require_unchanged(
        stored_asset_id(full_item.get("assetId")) == asset_id_number(request.asset_id),
        "The item's Asset ID has changed since; nothing was undone",
    )
    previous = request.previous_asset_id
    if refused := await restore_refusal(
        asset_ids, token, previous, item_id=item_id, shared_before=request.previous_shared_with
    ):
        raise HTTPException(status_code=409, detail=refused)
    logger.info(f"Restoring Asset ID {previous} on item {item_id}")
    await put_asset_id(client, token, full_item, previous)
    return {"message": "Asset ID restored"}
