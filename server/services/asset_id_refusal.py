"""Refuse Asset IDs a companion write must never store (ADR 0002).

An Asset ID is refused when it is in Homebox's automatic zone (999-000 and up) or when
another item or location already holds that number. Every write path that can carry an
Asset ID (item create, item update, the inline check on the item page) asks here, so the
wording and the rule are the same everywhere.
"""

from __future__ import annotations

from collections.abc import Collection
from dataclasses import dataclass

from homebox_companion.core.messages import short_name
from server.services.asset_id_reader import AssetIdHolder, AssetIdReader
from server.services.asset_ids import AUTOMATIC_ZONE_START, asset_id_number, format_asset_id

ZONE_MESSAGE = "999-000 and up are automatic asset IDs"
"""Also the frontend's wording (``frontend/src/lib/utils/sharedMessages.json``)."""


@dataclass(frozen=True)
class AssetIdRefusal:
    """Why an Asset ID may not be written."""

    code: str
    """``"automatic_zone"`` or ``"held"``."""

    message: str
    holder: AssetIdHolder | None = None


async def check_asset_id(
    reader: AssetIdReader,
    token: str,
    asset_id: int | str | None,
    *,
    exclude_id: str | None = None,
) -> AssetIdRefusal | None:
    """Return why ``asset_id`` may not be written, or ``None`` if it may.

    ``exclude_id`` is the item being written, so re-saving an item with its own Asset ID
    is not refused. No Asset ID (empty, 0) is always fine.
    """
    number = asset_id_number(asset_id)
    if number <= 0:
        return None
    if number >= AUTOMATIC_ZONE_START:
        return AssetIdRefusal(code="automatic_zone", message=ZONE_MESSAGE)
    holder = await reader.holder(token, number, exclude_id=exclude_id)
    if holder is not None:
        kind = "location" if holder.is_location else "item"
        return AssetIdRefusal(
            code="held",
            message=f"Asset ID {format_asset_id(number)} is already on {kind} '{short_name(holder.name)}'",
            holder=holder,
        )
    return None


async def shared_with(reader: AssetIdReader, token: str, number: int, *, item_id: str) -> list[str]:
    """Who else holds tag number ``number`` besides ``item_id`` (ids), for a later restore."""
    if not 0 < number < AUTOMATIC_ZONE_START:
        return []
    return [h.id for h in await reader.holders_of(token, number, exclude_id=item_id)]


async def restore_refusal(
    reader: AssetIdReader,
    token: str,
    previous: int,
    *,
    item_id: str,
    shared_before: Collection[str] = (),
) -> str | None:
    """Why an Undo may not put ``previous`` back on ``item_id``, or ``None`` if it may.

    Undo restores the state before the write, so the automatic zone is fine and so are the
    holders that shared the number then (``shared_before``); only someone who took the number
    since blocks it.
    """
    if not 0 < previous < AUTOMATIC_ZONE_START:
        return None
    for holder in await reader.holders_of(token, previous, exclude_id=item_id):
        if holder.id not in shared_before:
            kind = "location" if holder.is_location else "item"
            return f"Asset ID {format_asset_id(previous)} is already on {kind} '{short_name(holder.name)}'"
    return None
