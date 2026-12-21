"""The search index on disk: one JSON snapshot per Homebox group, in the data directory beside
``settings.yaml`` (``data/search-index/<group id>.json``).

A snapshot carries ``FORMAT_VERSION``. A snapshot of another version (or an unreadable one) is
not loaded: the index starts empty and the next request rebuilds it. Bump the version whenever
what ``SearchIndex.to_snapshot`` writes changes meaning or shape (a new field on ``IndexedItem``,
vectors next to the items).
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any

from loguru import logger

FORMAT_VERSION = 2
SNAPSHOT_DIR = "search-index"
"""The snapshots' folder inside the data directory."""

_SAFE_GROUP_ID = re.compile(r"[A-Za-z0-9_-]+")


def snapshot_path(directory: Path, group_id: str) -> Path:
    """Where ``group_id``'s snapshot lives; a group id that isn't a plain id is refused."""
    if not _SAFE_GROUP_ID.fullmatch(group_id):
        raise ValueError(f"Not a group id: {group_id!r}")
    return directory / f"{group_id}.json"


def write_snapshot(path: Path, data: dict[str, Any]) -> None:
    """Write ``data`` (with the format version) atomically: a crash leaves the old snapshot."""
    path.parent.mkdir(parents=True, exist_ok=True)
    partial = path.with_suffix(".json.partial")
    partial.write_text(json.dumps({"format": FORMAT_VERSION, **data}, ensure_ascii=False), encoding="utf-8")
    os.replace(partial, path)


def read_snapshot(path: Path) -> dict[str, Any] | None:
    """The snapshot at ``path``, or ``None`` when there is none, it can't be read, or it was
    written in another format version (the index is then rebuilt)."""
    if not path.exists():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        logger.warning(f"Search index snapshot {path} unreadable, rebuilding: {error!r}")
        return None
    if not isinstance(data, dict) or data.get("format") != FORMAT_VERSION:
        version = data.get("format") if isinstance(data, dict) else None
        logger.info(f"Search index snapshot {path} has format {version}, not {FORMAT_VERSION}: rebuilding")
        return None
    return data
