"""The Asset ID rule (ADR 0002, ``docs/adr/0002-asset-id-ceiling.md``).

Asset IDs 000-001 to 998-999 (1 to 998,999) are tag numbers: the numbers printed on
asset tags. 999-000 and up is Homebox's automatic zone. An item is **Tagged** exactly
when its asset ID is a tag number, so 0, -1 and anything at or above 999-000 mean not
Tagged; the companion stores no separate marker.

The frontend twin is ``frontend/src/lib/utils/assetId.ts``. Both are tested against the
same case table (``frontend/src/lib/utils/assetIdCases.json``) so they cannot drift.
"""

from __future__ import annotations

import re

__all__ = [
    "AUTOMATIC_ZONE_START",
    "TAG_NUMBER_MAX",
    "asset_id_number",
    "compact_asset_id",
    "format_asset_id",
    "is_tagged",
    "normalize_asset_id",
    "stored_asset_id",
]

TAG_NUMBER_MAX = 998_999
"""The highest tag number, 998-999."""

AUTOMATIC_ZONE_START = 999_000
"""The first automatic asset ID, 999-000. No tag number is ever written at or above it."""


# Mirrors the frontend's compact-tag scanner (`frontend/src/lib/utils/scanCode.ts`):
# the compact QR-tag form (an optional leading "a", with at most one dash/space
# right after it, e.g. "a1110", "a 123123", "a123-123") and the bare printed
# "%03d-%03d" form with no "a" at all (e.g. "001-110", "1-110"). A plain number
# with no dash (e.g. "1110") is also accepted here — unlike free-text search,
# where a bare number is deliberately left as a text query, this field always
# means "this is an asset ID", so there's no ambiguity to preserve.
_ASSET_ID_TAG_RE = re.compile(r"^a[-\s]?(\d[\d-]*)$", re.IGNORECASE)
_ASSET_ID_DASHED_RE = re.compile(r"^(\d{1,3})\s*-\s*(\d{1,3})$")
_ASSET_ID_PLAIN_RE = re.compile(r"^(\d+)$")


def format_asset_id(number: int) -> str:
    """Format an asset ID the same way Homebox does: `%03d-%03d` on id/1000 and id%1000."""
    high, low = divmod(number, 1000)
    return f"{high:03d}-{low:03d}"


def normalize_asset_id(value: str | None) -> str | None:
    """Normalize a user-entered/scanned asset ID into Homebox's printed ``%03d-%03d`` form.

    The browser already normalizes via ``parseScannedCode()`` before it ever sends a
    request, but nothing enforced that server-side — this is what a non-browser caller
    (the MCP ``get_item_by_asset_id`` tool, a future API client) needs, and what stops a
    malformed value from silently reaching Homebox instead of 422ing at the edge.

    An empty/whitespace-only string normalizes to ``None`` (matches the frontend's
    "clear the field" convention: ``onChange(newValue || null)``). Raises ``ValueError``
    for anything that isn't recognizably an asset ID, which Pydantic turns into a 422.
    """
    if value is None:
        return None
    trimmed = value.strip()
    if not trimmed:
        return None

    tag_match = _ASSET_ID_TAG_RE.match(trimmed)
    if tag_match:
        return format_asset_id(int(tag_match.group(1).replace("-", "")))

    dashed_match = _ASSET_ID_DASHED_RE.match(trimmed)
    if dashed_match:
        return format_asset_id(int(dashed_match.group(1) + dashed_match.group(2)))

    plain_match = _ASSET_ID_PLAIN_RE.match(trimmed)
    if plain_match:
        return format_asset_id(int(plain_match.group(1)))

    raise ValueError(f"Invalid asset ID: {value!r}")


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


def stored_asset_id(value: object) -> int:
    """An Asset ID as Homebox returns it on an entity, as a number; 0 for none.

    Homebox prints every number as ``%03d-%03d`` on id/1000 and id%1000, so an automatic
    ID reads back as ``"1000-005"``, a form ``asset_id_number`` deliberately refuses
    (``assetIdCases.json``: ``"1000-000"`` is no asset ID a person types). Dashes dropped,
    the digits are the number; ``""`` (Homebox's "none") and anything else are 0.
    """
    if isinstance(value, int):
        return max(value, 0)
    digits = str(value or "").replace("-", "").strip()
    return int(digits) if digits.isdigit() else 0


def is_tagged(value: int | str | None) -> bool:
    """Whether an asset ID is a tag number (1 to 998,999), i.e. its holder is Tagged."""
    return 1 <= asset_id_number(value) <= TAG_NUMBER_MAX


def compact_asset_id(number: int) -> str:
    """The compact form a tag's Data Matrix encodes: ``1281`` -> ``"a1281"``, no leading zeros."""
    return f"a{number}"
