"""Product barcodes (spec #39): items carrying a barcode, and the UPCitemdb lookup.

Both routes normalise the code first (GTIN-13, or EAN-8; see
``server/services/product_barcodes.py``) and refuse anything else with 422.
"""

from __future__ import annotations

import asyncio
from datetime import date
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query

from homebox_companion import HomeboxClient
from server.services.barcode_lookup import BarcodeLookup, LookupResult
from server.services.companion_fields import BARCODE_FIELD
from server.services.entity_paths import fetch_ancestors
from server.services.item_state import read_item_state
from server.services.product_barcodes import normalized_or_422

from ..dependencies import get_barcode_lookup, get_client, get_local_date, get_token, require_auth
from ..schemas.barcodes import BarcodeMatch, BarcodeMatchesResponse

router = APIRouter(prefix="/barcode", dependencies=[Depends(require_auth)])

MAX_MATCHES = 100
"""Most items one barcode match lists; far more than one household has of one product."""


@router.get("/{code}/items")
async def items_with_barcode(
    code: str,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    today: Annotated[date, Depends(get_local_date)],
) -> BarcodeMatchesResponse:
    """Every item whose ``Barcode`` field holds exactly this code, archived items included, each
    with its state (lent, gone) for the row's mini stamp.

    Homebox's custom-field filter matches exactly (probed in tests/test_barcode_live.py).
    Each item's location path and full record (lists carry no custom fields, so no loan) are
    fetched concurrently; a failed path fetch leaves it empty, a failed record reads the state
    from the summary (Gone still shows; a loan doesn't).
    """
    normalized = normalized_or_422(code)
    response = await client.list_items(
        token, custom_fields={BARCODE_FIELD: normalized}, include_archived=True, page_size=MAX_MATCHES
    )
    raw_items: list[dict[str, Any]] = response.get("items") or []

    paths, fulls = await asyncio.gather(
        asyncio.gather(*(fetch_ancestors(client, token, item["id"]) for item in raw_items)),
        asyncio.gather(*(client.get_item(token, item["id"]) for item in raw_items), return_exceptions=True),
    )
    items = [
        BarcodeMatch(
            id=item["id"],
            name=item.get("name", ""),
            assetId=item.get("assetId") or None,
            quantity=item.get("quantity") or 1,
            thumbnailId=item.get("imageId"),
            archived=bool(item.get("archived")),
            path=path,
            state=read_item_state(item if isinstance(full, BaseException) else {**item, **full}, today),
        )
        for item, path, full in zip(raw_items, paths, fulls, strict=True)
    ]
    return BarcodeMatchesResponse(code=normalized, items=items)


@router.get("/{code}/lookup")
async def lookup_barcode(
    code: str,
    lookup: Annotated[BarcodeLookup, Depends(get_barcode_lookup)],
    refresh: Annotated[bool, Query(description="Skip the cache once and replace the entry")] = False,
) -> LookupResult:
    """What UPCitemdb knows about the code: a hit, a miss, limit reached or an error.

    Served from the disk cache when it can (hits forever, misses for 30 days);
    ``refresh=true`` is Look up again.
    """
    return await lookup.lookup(normalized_or_422(code), refresh=refresh)
