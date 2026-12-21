"""Write an item's Asset ID, and undo that write (spec #39, Tag an existing item).

- ``POST /items/{id}/asset-id``: put a tag number on an item. The same refusal rule as item
  update (automatic zone, already held), a GET-merge-PUT so no other field is lost, and the
  answer carries the item's previous Asset ID as a number so the caller can offer Undo.
- ``POST /items/{id}/asset-id/restore``: put that previous number back. It is its own route
  because the previous Asset ID of a not-Tagged item is usually in the automatic zone, which
  the ordinary update refuses. Restoring only happens while the item still carries the number
  the write put there, and a previous tag number someone else has taken since is refused.
"""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from loguru import logger
from pydantic import BaseModel, ConfigDict, Field, field_validator

from homebox_companion import HomeboxClient
from server.schemas.items import ItemUpdateRequest
from server.services.asset_id_reader import AssetIdReader
from server.services.asset_id_refusal import check_asset_id
from server.services.asset_ids import AUTOMATIC_ZONE_START, asset_id_number, format_asset_id, normalize_asset_id

from ..dependencies import get_asset_id_reader, get_client, get_token
from .items import _build_item_update_payload, _get_item_or_404

router = APIRouter()


def _digits_number(value: Any) -> int:
    """An Asset ID as Homebox returns it ("001-044", "1000-005", 44) as a number; 0 for none."""
    if isinstance(value, int):
        return max(value, 0)
    digits = str(value or "").replace("-", "").strip()
    return int(digits) if digits.isdigit() else 0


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


class RestoreAssetIdRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    asset_id: str = Field(alias="assetId")
    """The Asset ID the write put on the item; restoring only happens while it is still there."""
    previous_asset_id: int = Field(alias="previousAssetId", ge=0)


async def _write(client: HomeboxClient, token: str, item_id: str, full_item: dict[str, Any], number: int) -> None:
    payload = _build_item_update_payload(full_item, ItemUpdateRequest())
    # Set directly: a restored automatic-zone number ("1000-005") is not a form the request
    # model normalises, and the rule for it is checked by the caller.
    payload["assetId"] = format_asset_id(number) if number > 0 else None
    await client.update_item(token, item_id, payload)


@router.post("/items/{item_id}/asset-id")
async def put_item_asset_id(
    item_id: str,
    request: PutAssetIdRequest,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    asset_ids: Annotated[AssetIdReader, Depends(get_asset_id_reader)],
) -> PutAssetIdResponse:
    """Put an Asset ID on an item, keeping every other field."""
    full_item = await _get_item_or_404(client, token, item_id)
    refusal = await check_asset_id(asset_ids, token, request.asset_id, exclude_id=item_id)
    if refusal:
        raise HTTPException(status_code=422, detail=refusal.message)
    previous = _digits_number(full_item.get("assetId"))
    number = asset_id_number(request.asset_id)
    logger.info(f"Putting Asset ID {request.asset_id} on item {item_id} (was {previous})")
    await _write(client, token, item_id, full_item, number)
    return PutAssetIdResponse(assetId=request.asset_id, previousAssetId=previous)


@router.post("/items/{item_id}/asset-id/restore")
async def restore_item_asset_id(
    item_id: str,
    request: RestoreAssetIdRequest,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    asset_ids: Annotated[AssetIdReader, Depends(get_asset_id_reader)],
) -> dict[str, str]:
    """Undo ``put_item_asset_id``: put the previous Asset ID back (409 if that cannot be done)."""
    full_item = await _get_item_or_404(client, token, item_id)
    written = asset_id_number(request.asset_id)
    if _digits_number(full_item.get("assetId")) != written:
        raise HTTPException(status_code=409, detail="The item's Asset ID has changed since; nothing was undone")
    previous = request.previous_asset_id
    if 0 < previous < AUTOMATIC_ZONE_START:
        refusal = await check_asset_id(asset_ids, token, previous, exclude_id=item_id)
        if refusal:
            raise HTTPException(status_code=409, detail=refusal.message)
    logger.info(f"Restoring Asset ID {previous} on item {item_id}")
    await _write(client, token, item_id, full_item, previous)
    return {"message": "Asset ID restored"}
