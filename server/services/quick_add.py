"""Save one Quick-add draft as an item, all or nothing (spec #42, Saving).

Create, then GET-merge-PUT for the fields Homebox's create can't take (Asset ID, manufacturer,
model, serial, price, purchased from, notes, the ``Barcode`` custom field). With a "move tag from"
holder its Asset ID is cleared first. If the create or the PUT fails, the new item is deleted and
the holder's Asset ID put back, so nothing is kept in Homebox. Every write goes through the client,
so the search index hears of each one (ADR 0001).
"""

from __future__ import annotations

from typing import Any

from fastapi import HTTPException
from loguru import logger

from homebox_companion import HomeboxAuthError, HomeboxClient
from homebox_companion.core.messages import plain_reason, short_name
from homebox_companion.homebox import ItemCreate
from server.schemas.item_state import DraftValues
from server.schemas.items import ItemUpdateRequest
from server.schemas.limits import CUSTOM_FIELD_MAX_BYTES, clip_bytes
from server.schemas.quick_add import MovedFrom, QuickAddRequest, QuickAddResponse
from server.services.asset_id_reader import AssetIdReader
from server.services.asset_id_refusal import ZONE_MESSAGE, check_asset_id
from server.services.asset_ids import AUTOMATIC_ZONE_START, asset_id_number, stored_asset_id
from server.services.companion_fields import BARCODE_FIELD
from server.services.entity_writes import get_entity_or_404, item_update_payload, put_asset_id
from server.services.product_barcodes import normalized_or_422

NO_ASSET_ID = 0


async def _holder_to_move_from(
    reader: AssetIdReader, token: str, request: QuickAddRequest, client: HomeboxClient
) -> tuple[dict[str, Any], MovedFrom] | None:
    """Check the draft's Asset ID (422 when refused) and fetch the holder it moves from, if any."""
    if request.asset_id is None:
        if request.move_tag_from:
            raise HTTPException(status_code=422, detail="moveTagFrom needs an assetId")
        return None
    number = asset_id_number(request.asset_id)
    if not request.move_tag_from:
        if refusal := await check_asset_id(reader, token, number):
            raise HTTPException(status_code=422, detail=refusal.message)
        return None
    if number >= AUTOMATIC_ZONE_START:
        raise HTTPException(status_code=422, detail=ZONE_MESSAGE)
    holder = await reader.holder(token, number)
    if holder is None or holder.id != request.move_tag_from:
        raise HTTPException(status_code=409, detail=f"The tag {request.asset_id} has moved since: scan it again")
    old = await get_entity_or_404(client, token, holder.id, "The current holder")
    return old, MovedFrom(id=holder.id, name=holder.name, isLocation=holder.is_location)


def _changes(request: QuickAddRequest, tag_ids: list[str]) -> ItemUpdateRequest:
    given = request.model_dump(
        by_alias=True,
        exclude_none=True,
        include={"asset_id", *DraftValues.model_fields},
    )
    barcode = normalized_or_422(request.barcode) if request.barcode else None
    # The AI's values: nobody can shorten them on screen, so they are cut to what Homebox takes.
    fields = {
        name: clip_bytes(value, CUSTOM_FIELD_MAX_BYTES)
        for name, value in request.custom_fields.items()
        if value.strip()
    }
    if barcode:
        fields[BARCODE_FIELD] = barcode
    return ItemUpdateRequest.model_validate({**given, "tagIds": tag_ids, **({"fields": fields} if fields else {})})


async def _roll_back(
    client: HomeboxClient, token: str, created_id: str | None, old: dict[str, Any] | None, number: int
) -> None:
    """Undo what was written so far; a failure here is logged, the original error is what the caller raises."""
    if created_id:
        try:
            await client.delete_item(token, created_id)
        except Exception as error:  # noqa: BLE001
            logger.error(f"Could not delete {created_id} after a failed Quick-add save: {error}")
    if old is not None:
        try:
            await put_asset_id(client, token, old, number)
        except Exception as error:  # noqa: BLE001
            logger.error(
                f"Could not put Asset ID {number} back on {old.get('id')} after a failed Quick-add save: {error}"
            )


async def save_quick_add(
    client: HomeboxClient, reader: AssetIdReader, token: str, request: QuickAddRequest, valid_tag_ids: set[str]
) -> QuickAddResponse:
    """Create the item (see the module docstring); 422 for a refused Asset ID or barcode, 502 when Homebox fails."""
    changes = _changes(request, [tag for tag in request.tag_ids if tag in valid_tag_ids])
    moving = await _holder_to_move_from(reader, token, request, client)
    old = moving[0] if moving else None
    old_number = stored_asset_id(old.get("assetId")) if old else NO_ASSET_ID

    created_id: str | None = None
    try:
        if old is not None:
            await put_asset_id(client, token, old, NO_ASSET_ID)
        created = await client.create_item(
            token,
            ItemCreate(
                name=request.name,
                quantity=request.quantity,
                description=request.description or "",
                parentId=request.location_id,
                tagIds=changes.tag_ids or None,
            ),
        )
        created_id = created["id"]
        full = await client.get_item(token, created_id)
        item = await client.update_item(token, created_id, item_update_payload(full, changes))
    except Exception as error:
        logger.warning(f"Quick-add save of '{request.name}' failed, rolling back: {error}")
        await _roll_back(client, token, created_id, old, old_number)
        if isinstance(error, HomeboxAuthError | HTTPException):
            raise
        reason = plain_reason(error).rstrip(".")
        raise HTTPException(
            status_code=502,
            detail=f"Could not save '{short_name(request.name)}': {reason}. Nothing was saved.",
        ) from error
    return QuickAddResponse(item=item, movedFrom=moving[1] if moving else None)
