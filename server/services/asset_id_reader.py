"""Read Homebox's asset IDs for the Asset ID rule (ADR 0002).

Two questions, asked fresh of Homebox on every call (no cache, see below):

- ``highest``: the highest asset ID across all items, locations and archived items,
  and the highest one inside the tag range (1 to 998,999). The startup ceiling check
  warns when the first is below 999-000; the Next tag number is kept above the second.
- ``holder``: who holds a given asset ID (item or location, with name and id), so a
  write can refuse a tag number that is already taken and name the holder.

How (probed live in ``tests/test_asset_id_rule_live.py`` against Homebox 0.26.1):
``/entities?orderBy=assetId`` sorts ascending by asset ID, but lists items and
locations separately (``isLocation=true``) and only includes archived entities with
``includeArchived=true``. So each of the two lists is read sorted: its last entry is
its highest asset ID, and the highest tag number is found by a binary search for the
last entry below 999-000, one ``pageSize=1`` page per probe. That is a few dozen small
calls at most, never a walk through the whole inventory, so nothing is cached and a
write never has to invalidate anything. ``/assets/{id}`` matches every entity holding
an asset ID, items, locations and archived items alike, which answers ``holder``.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from homebox_companion import HomeboxClient
from server.schemas.items import format_asset_id
from server.services.asset_ids import AUTOMATIC_ZONE_START


@dataclass(frozen=True)
class HighestAssetIds:
    """Homebox's highest asset IDs; 0 where there is none."""

    highest: int
    """Highest asset ID across all items, locations and archived items."""

    highest_tag_number: int
    """Highest asset ID in the tag range (1 to 998,999)."""


@dataclass(frozen=True)
class AssetIdHolder:
    """An item or location that holds an asset ID."""

    id: str
    name: str
    is_location: bool


def _homebox_asset_id(entity: dict[str, Any]) -> int:
    """An entity's asset ID as a number, read the way Homebox parses it (dashes dropped).

    Homebox serializes asset IDs of 0 and below as ``""``.
    """
    raw = str(entity.get("assetId") or "").replace("-", "")
    return int(raw) if raw.isdigit() else 0


class AssetIdReader:
    """Reads Homebox's highest asset IDs and who holds an asset ID.

    Usage:
        reader = AssetIdReader(client)
        highs = await reader.highest(token)
        holder = await reader.holder(token, 1281, exclude_id=item_id)
    """

    def __init__(self, client: HomeboxClient) -> None:
        self._client = client

    async def highest(self, token: str) -> HighestAssetIds:
        """Read the highest asset ID and the highest tag number, over items and locations."""
        items = await _SortedList(self._client, token, is_location=False).highs()
        locations = await _SortedList(self._client, token, is_location=True).highs()
        return HighestAssetIds(
            highest=max(items.highest, locations.highest),
            highest_tag_number=max(items.highest_tag_number, locations.highest_tag_number),
        )

    async def holder(self, token: str, asset_id: int, *, exclude_id: str | None = None) -> AssetIdHolder | None:
        """Find the item or location holding ``asset_id``, or ``None`` if nobody does.

        ``exclude_id`` leaves out the entity being written, so re-saving an item with
        its own asset ID does not find the item itself. Asset IDs of 0 and below mean
        "no asset ID" and are never held.
        """
        if asset_id <= 0:
            return None
        for entity in await self._client.find_by_asset_id(token, format_asset_id(asset_id)):
            if entity.get("id") == exclude_id:
                continue
            return AssetIdHolder(
                id=entity["id"],
                name=entity.get("name", ""),
                is_location=bool((entity.get("entityType") or {}).get("isLocation")),
            )
        return None


class _SortedList:
    """One of Homebox's entity lists (items or locations, archived included), by asset ID."""

    def __init__(self, client: HomeboxClient, token: str, *, is_location: bool) -> None:
        self._client = client
        self._token = token
        self._is_location = is_location
        self._seen: dict[int, int] = {}
        self._total = 0

    async def _asset_id_at(self, index: int) -> int:
        """The asset ID at ``index`` (0-based) of the ascending list; also learns the total."""
        if index not in self._seen:
            response = await self._client.list_items(
                self._token,
                is_location=self._is_location,
                include_archived=True,
                order_by="assetId",
                page=index + 1,
                page_size=1,
            )
            self._total = response.get("total", 0)
            entries = response.get("items") or []
            # The list shrank between calls: treat the gone entry as past the tag range.
            self._seen[index] = _homebox_asset_id(entries[0]) if entries else AUTOMATIC_ZONE_START
        return self._seen[index]

    async def highs(self) -> HighestAssetIds:
        await self._asset_id_at(0)
        if self._total == 0:
            return HighestAssetIds(highest=0, highest_tag_number=0)

        last = self._total - 1
        highest = await self._asset_id_at(last)

        # Find the last index whose asset ID is below the automatic zone. Invariant:
        # everything at ``above`` and after is automatic; ``below`` is not (or is -1).
        below, above = -1, self._total
        if highest < AUTOMATIC_ZONE_START:
            below = last
        while above - below > 1:
            middle = (below + above) // 2
            if await self._asset_id_at(middle) < AUTOMATIC_ZONE_START:
                below = middle
            else:
                above = middle

        tag_number = await self._asset_id_at(below) if below >= 0 else 0
        return HighestAssetIds(highest=max(highest, 0), highest_tag_number=max(tag_number, 0))
