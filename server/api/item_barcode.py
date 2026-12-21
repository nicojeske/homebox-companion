"""Write an item's product barcode, and undo that write (spec #39, Put on an existing item).

- ``POST /items/{id}/barcode``: set the item's ``Barcode`` custom field. A GET-merge-PUT through
  ``merge_barcode_field``, so every other custom field keeps its id (Homebox deletes fields
  missing from a PUT). An item that already carries a different barcode is refused (409)
  unless ``replace`` is true. The answer carries the previous value for Undo.
- ``POST /items/{id}/barcode/restore``: put that previous value back (or remove the field when
  there was none), only while the item still carries the barcode the write put there.
"""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from loguru import logger
from pydantic import BaseModel, ConfigDict, Field

from homebox_companion import HomeboxClient
from server.services.companion_fields import BARCODE_FIELD
from server.services.entity_writes import get_entity_or_404, put_entity, require_unchanged
from server.services.item_fields import merge_custom_fields
from server.services.product_barcodes import merge_barcode_field, normalized_or_422

from ..dependencies import get_client, get_token

router = APIRouter()


def _current_barcode(full_item: dict[str, Any]) -> str | None:
    """The item's Barcode field value, or ``None`` when it has none (or an empty one)."""
    for entry in full_item.get("fields") or []:
        if entry.get("name") == BARCODE_FIELD:
            return (entry.get("textValue") or "").strip() or None
    return None


class PutBarcodeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str
    replace: bool = False
    """Allow overwriting a different barcode the item already carries."""


class PutBarcodeResponse(BaseModel):
    code: str
    previousCode: str | None
    """The Barcode the item carried before (None = no Barcode field), for ``restore``."""


class RestoreBarcodeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str
    """The barcode the write put on the item; restoring only happens while it is still there."""
    previous_code: str | None = Field(default=None, alias="previousCode")


@router.post("/items/{item_id}/barcode")
async def put_item_barcode(
    item_id: str,
    request: PutBarcodeRequest,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
) -> PutBarcodeResponse:
    """Put a product barcode on an item, keeping every other field."""
    code = normalized_or_422(request.code)
    full_item = await get_entity_or_404(client, token, item_id)
    previous = _current_barcode(full_item)
    if previous is not None and previous != code and not request.replace:
        raise HTTPException(status_code=409, detail=f"The item already has the barcode {previous}")
    logger.info(f"Putting barcode {code} on item {item_id} (was {previous})")
    await put_entity(client, token, full_item, fields=merge_barcode_field(full_item.get("fields"), code))
    return PutBarcodeResponse(code=code, previousCode=previous)


@router.post("/items/{item_id}/barcode/restore")
async def restore_item_barcode(
    item_id: str,
    request: RestoreBarcodeRequest,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
) -> dict[str, str]:
    """Undo ``put_item_barcode``: put the previous barcode back, or remove the field."""
    code = normalized_or_422(request.code)
    full_item = await get_entity_or_404(client, token, item_id)
    require_unchanged(_current_barcode(full_item) == code, "The item's barcode has changed since; nothing was undone")
    previous = request.previous_code or None
    logger.info(f"Restoring barcode {previous} on item {item_id}")
    # The old value goes back exactly as it was, even a hand-typed one that is no product barcode.
    fields = merge_custom_fields(full_item.get("fields"), {BARCODE_FIELD: previous})
    await put_entity(client, token, full_item, fields=fields)
    return {"message": "Barcode restored"}
