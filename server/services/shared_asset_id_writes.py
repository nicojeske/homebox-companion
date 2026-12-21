"""Fixing a Shared asset ID (spec #45, Cleanup; ticket #159): clear the holders that do not carry the tag.

Both writes are the Asset ID rule's clear (``put_asset_id(..., 0)``: a GET-merge-PUT writing "000-000",
so the entity drops to the automatic zone at Homebox's next start and counts as Not tagged), on items
and locations alike. The holders are read fresh from Homebox. If a write fails the ones already
cleared are put back before the error goes on. ``restore`` is the Undo: the numbers go back on what
the fix cleared (holders sharing again is what Undo restores, so it is allowed).
"""

from __future__ import annotations

from dataclasses import dataclass

from fastapi import HTTPException
from loguru import logger

from homebox_companion import HomeboxClient
from server.services.asset_id_reader import AssetIdHolder, AssetIdReader
from server.services.asset_ids import asset_id_number, stored_asset_id
from server.services.entity_writes import get_entity_or_404, put_asset_id

NO_ASSET_ID = 0


@dataclass(frozen=True, slots=True)
class Cleared:
    """A holder whose number was cleared, and the number to put back."""

    holder: AssetIdHolder
    number: int


async def clear_holders(
    client: HomeboxClient, reader: AssetIdReader, token: str, asset_id: str, carrier_id: str | None
) -> list[Cleared]:
    """Clear every holder of ``asset_id`` but ``carrier_id`` (none: every holder). 409 when the number
    is no longer shared or the carrier does not hold it."""
    number = asset_id_number(asset_id)
    holders = await reader.holders_of(token, number)
    if len(holders) < 2:
        raise HTTPException(status_code=409, detail=f"{asset_id} is not shared any more")
    if carrier_id is not None and carrier_id not in {h.id for h in holders}:
        raise HTTPException(status_code=409, detail=f"That does not carry {asset_id}")
    cleared: list[Cleared] = []
    try:
        for holder in holders:
            if holder.id == carrier_id:
                continue
            entity = await get_entity_or_404(client, token, holder.id, "A holder")
            await put_asset_id(client, token, entity, NO_ASSET_ID)
            cleared.append(Cleared(holder, number))
    except Exception:
        await _put_back_quietly(client, token, cleared)
        raise
    return cleared


async def restore(client: HomeboxClient, token: str, entries: list[tuple[str, int]]) -> None:
    """Put each ``(id, number)`` back; 409 (nothing written) when one of them has a number again."""
    entities = []
    for entity_id, number in entries:
        entity = await get_entity_or_404(client, token, entity_id, "A holder")
        if stored_asset_id(entity.get("assetId")) != NO_ASSET_ID:
            raise HTTPException(status_code=409, detail="It has an Asset ID again; nothing was undone")
        entities.append((entity, number))
    for entity, number in entities:
        await put_asset_id(client, token, entity, number)


async def _put_back_quietly(client: HomeboxClient, token: str, cleared: list[Cleared]) -> None:
    for done in cleared:
        try:
            await put_asset_id(client, token, await get_entity_or_404(client, token, done.holder.id), done.number)
        except Exception as e:  # noqa: BLE001 - the caller re-raises the original failure
            logger.error(f"Could not put Asset ID {done.number} back on {done.holder.id} after a failed fix: {e}")
