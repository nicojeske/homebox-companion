"""Refuse Asset IDs a companion write must never store (ADR 0002).

An Asset ID is refused when it is in Homebox's automatic zone (999-000 and up) or when
another item or location already holds that number. Every write path that can carry an
Asset ID (item create, item update, the inline check on the item page) asks here, so the
wording and the rule are the same everywhere.
"""

from __future__ import annotations

from dataclasses import dataclass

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
            message=f"Asset ID {format_asset_id(number)} is already on {kind} '{holder.name}'",
            holder=holder,
        )
    return None
