"""Move an asset tag from the entity that holds it to another item (spec #39, Move tag here).

- ``POST /asset-ids/move``: clear the old holder's asset ID (to "000-000", Homebox rejects
  null; the entity is then not Tagged and gets an automatic ID at Homebox's next restart),
  then set the number on the target item. The holder is an item or a location (Homebox
  calls both entities). Both writes are a GET-merge-PUT; if the second fails the first is put
  back. Without ``itemId`` only the holder is cleared: the caller's item does not exist yet
  (Capture and Review) and takes the number when it is created.
- ``POST /asset-ids/move/restore``: Undo, one operation that puts both asset IDs back.
"""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from loguru import logger
from pydantic import BaseModel, ConfigDict, Field, field_validator

from homebox_companion import HomeboxClient
from homebox_companion.core.exceptions import HomeboxAPIError
from server.schemas.items import ItemUpdateRequest
from server.services.asset_id_reader import AssetIdReader
from server.services.asset_id_refusal import check_asset_id
from server.services.asset_ids import AUTOMATIC_ZONE_START, asset_id_number, format_asset_id, normalize_asset_id

from ..dependencies import get_asset_id_reader, get_client, get_token
from .item_asset_id import _digits_number
from .items import _build_item_update_payload, _get_item_or_404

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
    item_id: str | None = Field(default=None, alias="itemId")
    """The item that takes the number; None when it does not exist yet."""

    @field_validator("asset_id", mode="before")
    @classmethod
    def _normalize(cls, value: str) -> str:
        return _tag_number(value)


class MoveAssetIdResponse(BaseModel):
    assetId: str
    previousAssetId: int
    """The target item's own Asset ID before the move, as a number (0 = none)."""
    holder: MoveHolder


class RestoreMoveRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    asset_id: str = Field(alias="assetId")
    item_id: str | None = Field(default=None, alias="itemId")
    previous_asset_id: int = Field(default=0, alias="previousAssetId", ge=0)
    holder_id: str = Field(alias="holderId")

    @field_validator("asset_id", mode="before")
    @classmethod
    def _normalize(cls, value: str) -> str:
        return _tag_number(value)


async def _get_entity_or_404(client: HomeboxClient, token: str, entity_id: str, what: str) -> dict[str, Any]:
    try:
        return await client.get_item(token, entity_id)
    except HomeboxAPIError as e:
        if e.context.get("status_code") == 404:
            raise HTTPException(status_code=404, detail=f"{what} not found") from e
        raise


def _is_location(entity: dict[str, Any]) -> bool:
    return bool((entity.get("entityType") or {}).get("isLocation"))


async def _write_entity(client: HomeboxClient, token: str, entity: dict[str, Any], number: int) -> None:
    """Write ``number`` as the Asset ID of an item or location, keeping everything else."""
    if _is_location(entity):
        await client.update_location_asset_id(token, entity["id"], format_asset_id(number))
        return
    payload = _build_item_update_payload(entity, ItemUpdateRequest())
    payload["assetId"] = format_asset_id(number)
    await client.update_item(token, entity["id"], payload)


async def _undo_quietly(client: HomeboxClient, token: str, entity: dict[str, Any], number: int) -> None:
    """Put a first write back after the second failed; a failure here is logged, not raised."""
    try:
        await _write_entity(client, token, entity, number)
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
    target: dict[str, Any] | None = None
    if request.item_id:
        target = await _get_item_or_404(client, token, request.item_id)
    holder = await asset_ids.holder(token, number, exclude_id=request.item_id)
    if holder is None:
        raise HTTPException(status_code=409, detail=f"Nobody holds {request.asset_id} any more")
    old = await _get_entity_or_404(client, token, holder.id, "The current holder")

    logger.info(f"Moving Asset ID {request.asset_id} from {holder.id} to {request.item_id or 'a new item'}")
    await _write_entity(client, token, old, NO_ASSET_ID)
    previous = 0
    if target is not None and request.item_id:
        previous = _digits_number(target.get("assetId"))
        try:
            await _write_entity(client, token, target, number)
        except Exception:
            await _undo_quietly(client, token, old, number)
            raise
    return MoveAssetIdResponse(
        assetId=request.asset_id,
        previousAssetId=previous,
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
    old = await _get_entity_or_404(client, token, request.holder_id, "The old holder")
    if _digits_number(old.get("assetId")) != NO_ASSET_ID:
        raise HTTPException(status_code=409, detail="The old holder has an Asset ID again; nothing was undone")

    target: dict[str, Any] | None = None
    if request.item_id:
        target = await _get_item_or_404(client, token, request.item_id)
        if _digits_number(target.get("assetId")) != number:
            raise HTTPException(status_code=409, detail="The item's Asset ID has changed since; nothing was undone")
        previous = request.previous_asset_id
        if 0 < previous < AUTOMATIC_ZONE_START:
            refusal = await check_asset_id(asset_ids, token, previous, exclude_id=request.item_id)
            if refusal:
                raise HTTPException(status_code=409, detail=refusal.message)
        await _write_entity(client, token, target, previous)
    elif (taker := await asset_ids.holder(token, number)) is not None:
        raise HTTPException(status_code=409, detail=f"Asset ID {request.asset_id} is on '{taker.name}' now")

    logger.info(f"Restoring Asset ID {request.asset_id} on {request.holder_id}")
    try:
        await _write_entity(client, token, old, number)
    except Exception:
        if target is not None:
            await _undo_quietly(client, token, target, number)
        raise
    return {"message": "Asset ID move undone"}
