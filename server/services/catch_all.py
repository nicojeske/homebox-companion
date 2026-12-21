"""The Catch-all location flag (spec #43, Locations): which locations "still need a real home".

Kept in the companion's data directory (beside ``settings.yaml``), not in Homebox: one JSON file
holding a set of location ids per Homebox group. A flagged id whose location no longer exists is
dropped on the next read that knows the existing ids (``flagged(group, existing)``); deleting a
location through the location service drops it at once (``drop``).
"""

from __future__ import annotations

import asyncio
import json
import os
from collections.abc import Collection
from pathlib import Path
from typing import TYPE_CHECKING

from loguru import logger

if TYPE_CHECKING:
    from homebox_companion.search import SearchIndex

CATCH_ALL_FILE = "catch-all.json"
"""The store's file name in the companion's data directory."""
FILE_VERSION = 1


async def flagged_in(store: CatchAllLocations, index: SearchIndex) -> frozenset[str]:
    """The index's group's flagged ids, a flagged id whose location is gone dropped on the way (not
    while the index is still building: it may not know every location yet). Every server read of the
    flags goes through here; the store's group key is ``index.group_id``, the same
    ``client.current_group_id`` the location service writes under."""
    return await store.flagged(index.group_id, None if index.status.building else set(index.locations))


class CatchAllLocations:
    """The flagged location ids of every group on disk.

    Usage:
        store = CatchAllLocations(DATA_DIR / CATCH_ALL_FILE)
        await store.set_flag(group_id, location_id, True)
        flagged = await store.flagged(group_id, existing=set(index.locations))
    """

    def __init__(self, file: Path) -> None:
        self._file = file
        self._groups: dict[str, set[str]] | None = None
        self._lock = asyncio.Lock()

    async def flagged(self, group_id: str, existing: Collection[str] | None = None) -> frozenset[str]:
        """The group's flagged ids. With ``existing`` (every location id the group has), ids not in
        it are dropped from the store first."""
        async with self._lock:
            groups = self._load()
            ids = groups.get(group_id, set())
            if existing is not None and (stale := ids - set(existing)):
                ids -= stale
                self._save(groups)
            return frozenset(ids)

    async def set_flag(self, group_id: str, location_id: str, flag: bool) -> None:
        async with self._lock:
            groups = self._load()
            ids = groups.setdefault(group_id, set())
            if flag == (location_id in ids):
                return
            if flag:
                ids.add(location_id)
            else:
                ids.discard(location_id)
            self._save(groups)

    async def drop(self, group_id: str, location_id: str) -> None:
        """Forget the flag of a location that was deleted."""
        await self.set_flag(group_id, location_id, False)

    def _load(self) -> dict[str, set[str]]:
        if self._groups is not None:
            return self._groups
        groups: dict[str, set[str]] = {}
        try:
            data = json.loads(self._file.read_text(encoding="utf-8"))
            groups = {str(group): {str(i) for i in ids} for group, ids in data["groups"].items()}
        except FileNotFoundError:
            pass
        except (ValueError, KeyError, TypeError, AttributeError) as e:
            logger.warning(f"Catch-all flags {self._file} are unreadable, starting empty: {e}")
        self._groups = groups
        return groups

    def _save(self, groups: dict[str, set[str]]) -> None:
        self._file.parent.mkdir(parents=True, exist_ok=True)
        body = {"version": FILE_VERSION, "groups": {g: sorted(ids) for g, ids in groups.items() if ids}}
        tmp = self._file.with_suffix(".tmp")
        tmp.write_text(json.dumps(body, indent=1), encoding="utf-8")
        os.replace(tmp, self._file)
