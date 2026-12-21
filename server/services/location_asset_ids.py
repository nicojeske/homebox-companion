"""The asset IDs of a group's locations (spec #45, Shared asset ID).

Locations are not in the Search index, so the problems service reads them from Homebox: its
location list (archived included) carries ``assetId`` on every summary, so a page or two is the
whole read, however many locations there are.
"""

from __future__ import annotations

from homebox_companion import HomeboxClient

PAGE_SIZE = 500

_generation = 0


def generation() -> int:
    """Bumped whenever a location's asset ID is written: what the problems service cached is stale."""
    return _generation


def forget() -> None:
    """A location's asset ID was written (Tag is on this one / On none of them, Move tag here)."""
    global _generation
    _generation += 1


async def read_location_asset_ids(client: HomeboxClient, token: str) -> dict[str, str]:
    """``{location id: asset ID as printed}`` for every location that has one."""
    found: dict[str, str] = {}
    page, seen = 1, 0
    while True:
        response = await client.list_items(
            token, is_location=True, include_archived=True, page=page, page_size=PAGE_SIZE
        )
        entries = response.get("items") or []
        for entry in entries:
            if entry.get("assetId"):
                found[entry["id"]] = entry["assetId"]
        seen += len(entries)
        if not entries or seen >= response.get("total", 0):
            return found
        page += 1
