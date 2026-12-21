"""Shared asset ID (spec #45, Cleanup; ticket #159): the finder the problems service plugs in.

A **tag number** (``000-001`` to ``998-999``) held by two or more entities is shared. Holders are
items (Gone ones too, since a scan resolves them) and locations; automatic asset IDs (``999-000`` and
up) and "none" are never looked at. Items come from the Search index; locations are not in it, so the
caller passes the ``{location id: asset ID}`` it read from Homebox.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Mapping
from dataclasses import dataclass

from homebox_companion.search import SearchIndex
from server.services.asset_ids import AUTOMATIC_ZONE_START, format_asset_id, stored_asset_id

__all__ = ["Holder", "shared_asset_ids"]


@dataclass(frozen=True, slots=True)
class Holder:
    id: str
    is_location: bool


def _tag_number(value: object) -> int:
    number = stored_asset_id(value)
    return number if 0 < number < AUTOMATIC_ZONE_START else 0


def shared_asset_ids(index: SearchIndex, location_asset_ids: Mapping[str, object]) -> dict[str, list[Holder]]:
    """Every shared tag number as printed (``"000-044"``) with its holders (two or more), numbers ascending."""
    held: dict[int, list[Holder]] = defaultdict(list)
    for item in index.items.values():
        if number := _tag_number(item.asset_id):
            held[number].append(Holder(item.id, False))
    for location_id, value in location_asset_ids.items():
        if location_id in index.locations and (number := _tag_number(value)):
            held[number].append(Holder(location_id, True))
    return {format_asset_id(n): holders for n, holders in sorted(held.items()) if len(holders) >= 2}
