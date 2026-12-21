"""Product barcodes (spec #39): items carrying a barcode, and the UPCitemdb lookup.

Both routes normalise the code first (GTIN-13, or EAN-8; see
``server/services/product_barcodes.py``) and refuse anything else with 422.
"""

from __future__ import annotations

import asyncio
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query
from loguru import logger

from homebox_companion import HomeboxClient
from server.services.barcode_lookup import BarcodeLookup, LookupResult
from server.services.product_barcodes import BARCODE_FIELD, normalize_product_barcode

from ..dependencies import get_barcode_lookup, get_client, get_token, require_auth
from ..schemas.barcodes import BarcodeMatch, BarcodeMatchesResponse
from ..schemas.items import ItemPathSegment

router = APIRouter(prefix="/barcode", dependencies=[Depends(require_auth)])

MAX_MATCHES = 100
"""Most items one barcode match lists; far more than one household has of one product."""


def _normalized_or_422(code: str) -> str:
    normalized = normalize_product_barcode(code)
    if normalized is None:
        raise HTTPException(status_code=422, detail="Not a product barcode")
    return normalized


@router.get("/{code}/items")
async def items_with_barcode(
    code: str,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
) -> BarcodeMatchesResponse:
    """Every item whose ``Barcode`` field holds exactly this code, archived items included.

    Homebox's custom-field filter matches exactly (probed in tests/test_barcode_live.py).
    Each item's location path is fetched concurrently; a failed path fetch leaves it empty.
    """
    normalized = _normalized_or_422(code)
    response = await client.list_items(
        token, custom_fields={BARCODE_FIELD: normalized}, include_archived=True, page_size=MAX_MATCHES
    )
    raw_items: list[dict[str, Any]] = response.get("items") or []

    path_results = await asyncio.gather(
        *(client.get_item_path(token, item["id"]) for item in raw_items),
        return_exceptions=True,
    )
    items: list[BarcodeMatch] = []
    for item, path_result in zip(raw_items, path_results, strict=True):
        raw_path: list[dict[str, Any]] = []
        if isinstance(path_result, BaseException):
            logger.warning(f"Failed to fetch path for item {item['id']}, path will be empty: {path_result}")
        else:
            raw_path = path_result
        items.append(
            BarcodeMatch(
                id=item["id"],
                name=item.get("name", ""),
                assetId=item.get("assetId") or None,
                thumbnailId=item.get("imageId"),
                archived=bool(item.get("archived")),
                # The path ends with the item itself (see items._build_item_detail).
                path=[ItemPathSegment(id=seg["id"], name=seg.get("name", "")) for seg in raw_path[:-1]],
            )
        )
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
    return await lookup.lookup(_normalized_or_422(code), refresh=refresh)
