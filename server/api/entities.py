"""Entity lookups for the scan router (spec #39).

Homebox 0.26 calls items and locations alike entities. A scan names one by asset ID
(``/a/{id}``, ``a1281``, ``001-281``) or by entity ID (``/item/{uuid}``,
``/location/{uuid}``); these routes say what that is:

- ``GET /entities/by-asset-id/{asset_id}``: every holder of the asset ID, through
  Homebox's ``/assets/{id}``, which finds items, locations and archived items alike.
- ``GET /entities/{entity_id}``: one entity, or 404.

Both project an entity the same way: name, item or location, archived, photo and
location path. The photo and path need a fetch per holder; a failure there leaves
them empty rather than failing the lookup.
"""

from __future__ import annotations

import asyncio
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from loguru import logger

from homebox_companion import HomeboxClient
from homebox_companion.core.exceptions import HomeboxAPIError
from server.schemas.entities import AssetHoldersResponse, EntityHolder
from server.schemas.items import ItemPathSegment
from server.services.asset_ids import normalize_asset_id

from ..dependencies import get_client, get_token

router = APIRouter()


def _project(entity: dict[str, Any], raw_path: list[dict[str, Any]]) -> EntityHolder:
    """Project a raw Homebox entity and its path (which ends with the entity itself)."""
    return EntityHolder(
        id=entity["id"],
        name=entity.get("name", ""),
        isLocation=bool((entity.get("entityType") or {}).get("isLocation")),
        archived=bool(entity.get("archived")),
        assetId=entity.get("assetId") or None,
        thumbnailId=entity.get("imageId"),
        path=[
            ItemPathSegment(id=seg["id"], name=seg.get("name", "")) for seg in raw_path if seg.get("id") != entity["id"]
        ],
    )


async def _holder(client: HomeboxClient, token: str, summary: dict[str, Any]) -> EntityHolder:
    """A holder from its /assets hit, completed with the full entity (photo) and its path."""
    full, path = await asyncio.gather(
        client.get_item(token, summary["id"]),
        client.get_item_path(token, summary["id"]),
        return_exceptions=True,
    )
    if isinstance(full, BaseException):
        logger.warning(f"Failed to fetch holder {summary['id']}, photo will be empty: {full}")
        full = {}
    if isinstance(path, BaseException):
        logger.warning(f"Failed to fetch path for holder {summary['id']}, path will be empty: {path}")
        path = []
    return _project({**summary, **full}, path)


@router.get("/entities/by-asset-id/{asset_id}")
async def get_asset_id_holders(
    asset_id: str,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
) -> AssetHoldersResponse:
    """Every item and location holding an asset ID, archived items included.

    ``asset_id`` takes any form a scan or a person gives (``a1281``, ``1-281``,
    ``001-281``); an unreadable one is a 422.
    """
    try:
        normalized = normalize_asset_id(asset_id)
    except ValueError:
        normalized = None
    if normalized is None:
        raise HTTPException(status_code=422, detail=f"Not an asset ID: {asset_id}")

    hits = await client.find_by_asset_id(token, normalized)
    holders = await asyncio.gather(*(_holder(client, token, hit) for hit in hits))
    return AssetHoldersResponse(assetId=normalized, holders=list(holders))


@router.get("/entities/{entity_id}")
async def get_entity(
    entity_id: str,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
) -> EntityHolder:
    """One item or location by its ID, or 404 when Homebox has no such entity."""
    full, path = await asyncio.gather(
        client.get_item(token, entity_id),
        client.get_item_path(token, entity_id),
        return_exceptions=True,
    )
    if isinstance(full, HomeboxAPIError) and full.context.get("status_code") in (400, 404):
        raise HTTPException(status_code=404, detail="No item or location with that ID") from full
    if isinstance(full, BaseException):
        raise full
    if isinstance(path, BaseException):
        logger.warning(f"Failed to fetch path for entity {entity_id}, path will be empty: {path}")
        path = []
    return _project(full, path)
