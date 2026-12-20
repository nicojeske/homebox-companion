"""The Asset ID rule (ADR 0002, ``docs/adr/0002-asset-id-ceiling.md``).

Asset IDs 000-001 to 998-999 (1 to 998,999) are tag numbers: the numbers printed on
asset tags. 999-000 and up is Homebox's automatic zone. An item is **Tagged** exactly
when its asset ID is a tag number, so 0, -1 and anything at or above 999-000 mean not
Tagged; the companion stores no separate marker.

The frontend twin is ``frontend/src/lib/utils/assetId.ts``. Both are tested against the
same case table (``frontend/src/lib/utils/assetIdCases.json``) so they cannot drift.
"""

from __future__ import annotations

from server.schemas.items import format_asset_id, normalize_asset_id

__all__ = [
    "AUTOMATIC_ZONE_START",
    "TAG_NUMBER_MAX",
    "asset_id_number",
    "compact_asset_id",
    "format_asset_id",
    "is_tagged",
]

TAG_NUMBER_MAX = 998_999
"""The highest tag number, 998-999."""

AUTOMATIC_ZONE_START = 999_000
"""The first automatic asset ID, 999-000. No tag number is ever written at or above it."""


def asset_id_number(value: int | str | None) -> int:
    """Return an asset ID as a number.

    Takes a number, Homebox's printed form (``"001-281"``, or ``""`` for no asset ID)
    or any form ``normalize_asset_id`` accepts (``"a1281"``). Empty and unreadable
    values are 0, Homebox's "no asset ID".
    """
    if isinstance(value, int):
        return value
    try:
        normalized = normalize_asset_id(value)
    except ValueError:
        return 0
    return int(normalized.replace("-", "")) if normalized else 0


def is_tagged(value: int | str | None) -> bool:
    """Whether an asset ID is a tag number (1 to 998,999), i.e. its holder is Tagged."""
    return 1 <= asset_id_number(value) <= TAG_NUMBER_MAX


def compact_asset_id(number: int) -> str:
    """The compact form a tag's Data Matrix encodes: ``1281`` -> ``"a1281"``, no leading zeros."""
    return f"a{number}"
