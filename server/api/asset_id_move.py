"""Move an asset tag from the entity that holds it to another item (spec #39, Move tag here).

- ``POST /asset-ids/move``: clear the old holder's asset ID (to "000-000", Homebox rejects
  null; the entity is then not Tagged and gets an automatic ID at Homebox's next restart),
  then set the number on the target item. The holder is an item or a location (Homebox
  calls both entities). Both writes are a GET-merge-PUT of the whole entity; if the second
  fails the first is put back. Capture and Review, whose item does not exist yet, call it
  right after creating the item, so nothing is cleared for an item that is never made.
- ``POST /asset-ids/move/restore``: Undo, one operation that puts both asset IDs back.
"""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from loguru import logger
from pydantic import BaseModel, ConfigDict, Field, field_validator

from homebox_companion import HomeboxClient
from server.services.asset_id_reader import AssetIdReader
from server.services.asset_id_refusal import restore_refusal, shared_with
from server.services.asset_ids import AUTOMATIC_ZONE_START, asset_id_number, normalize_asset_id, stored_asset_id
from server.services.entity_writes import get_entity_or_404, put_asset_id, require_unchanged

from ..dependencies import get_asset_id_reader, get_client, get_token

router = APIRouter()

NO_ASSET_ID = 0


def _tag_number(value: str) -> str:
    normalized = normalize_asset_id(value)
    number = asset_id_number(normalized) if normalized else 0
    if normalized is None or number <= 0:
        raise ValueError("An Asset ID is required")
    if number >= AUTOMATIC_ZONE_START:
        raise ValueError("999-000 and up are automatic asset IDs")
    return normalized


class MoveHolder(BaseModel):
    id: str
    name: str
    isLocation: bool


class MoveAssetIdRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    asset_id: str = Field(alias="assetId")
    item_id: str = Field(alias="itemId")
    """The item that takes the number."""

    @field_validator("asset_id", mode="before")
    @classmethod
    def _normalize(cls, value: str) -> str:
        return _tag_number(value)


class MoveAssetIdResponse(BaseModel):
    assetId: str
    previousAssetId: int
    """The target item's own Asset ID before the move, as a number (0 = none)."""
    previousSharedWith: list[str]
    """Who else held the item's previous number then (a shared Asset ID), for the restore."""
    holder: MoveHolder


class RestoreMoveRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    asset_id: str = Field(alias="assetId")
    item_id: str = Field(alias="itemId")
    previous_asset_id: int = Field(default=0, alias="previousAssetId", ge=0)
    previous_shared_with: list[str] = Field(default_factory=list, alias="previousSharedWith")
    holder_id: str = Field(alias="holderId")

    @field_validator("asset_id", mode="before")
    @classmethod
    def _normalize(cls, value: str) -> str:
        return _tag_number(value)


async def _undo_quietly(client: HomeboxClient, token: str, entity: dict[str, Any], number: int) -> None:
    """Put a first write back after the second failed; a failure here is logged, not raised."""
    try:
        await put_asset_id(client, token, entity, number)
    except Exception as e:  # noqa: BLE001 - the caller re-raises the original failure
        logger.error(f"Could not put Asset ID {number} back on {entity.get('id')} after a failed move: {e}")


@router.post("/asset-ids/move")
async def move_asset_id(
    request: MoveAssetIdRequest,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    asset_ids: Annotated[AssetIdReader, Depends(get_asset_id_reader)],
) -> MoveAssetIdResponse:
    """Clear the holder of an Asset ID and put the number on an item."""
    number = asset_id_number(request.asset_id)
    target = await get_entity_or_404(client, token, request.item_id)
    holder = await asset_ids.holder(token, number, exclude_id=request.item_id)
    if holder is None:
        raise HTTPException(status_code=409, detail=f"Nobody holds {request.asset_id} any more")
    old = await get_entity_or_404(client, token, holder.id, "The current holder")
    previous = stored_asset_id(target.get("assetId"))
    shared = await shared_with(asset_ids, token, previous, item_id=request.item_id)

    logger.info(f"Moving Asset ID {request.asset_id} from {holder.id} to {request.item_id}")
    await put_asset_id(client, token, old, NO_ASSET_ID)
    try:
        await put_asset_id(client, token, target, number)
    except Exception:
        await _undo_quietly(client, token, old, number)
        raise
    return MoveAssetIdResponse(
        assetId=request.asset_id,
        previousAssetId=previous,
        previousSharedWith=shared,
        holder=MoveHolder(id=holder.id, name=holder.name, isLocation=holder.is_location),
    )


@router.post("/asset-ids/move/restore")
async def restore_asset_id_move(
    request: RestoreMoveRequest,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    asset_ids: Annotated[AssetIdReader, Depends(get_asset_id_reader)],
) -> dict[str, str]:
    """Undo ``move_asset_id``: the old holder gets the number back and the item its old ID (409 if not possible)."""
    number = asset_id_number(request.asset_id)
    old = await get_entity_or_404(client, token, request.holder_id, "The old holder")
    require_unchanged(
        stored_asset_id(old.get("assetId")) == NO_ASSET_ID,
        "The old holder has an Asset ID again; nothing was undone",
    )
    target = await get_entity_or_404(client, token, request.item_id)
    require_unchanged(
        stored_asset_id(target.get("assetId")) == number,
        "The item's Asset ID has changed since; nothing was undone",
    )
    previous = request.previous_asset_id
    if refused := await restore_refusal(
        asset_ids, token, previous, item_id=request.item_id, shared_before=request.previous_shared_with
    ):
        raise HTTPException(status_code=409, detail=refused)
    await put_asset_id(client, token, target, previous)

    logger.info(f"Restoring Asset ID {request.asset_id} on {request.holder_id}")
    try:
        await put_asset_id(client, token, old, number)
    except Exception:
        await _undo_quietly(client, token, target, number)
        raise
    return {"message": "Asset ID move undone"}
