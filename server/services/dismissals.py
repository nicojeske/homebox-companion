"""The Dismissal store (spec #45, Cleanup; ticket #147): what the user said "leave it" about.

Kept in the companion's data directory (beside ``settings.yaml`` and the catch-all set), not in
Homebox: one JSON file holding the dismissals of every Homebox group. A dismissal names a ``kind``
and a ``subject``: an item id, a sorted pair of ids, an asset ID, or a Tag or location id. The
shapes are in ``KINDS``, the one place a new Cleanup kind registers its subject.

- ``note`` is for Vague name only: the folded name it was dismissed for. The problems service
  ignores the dismissal once the item's name key differs. Every other dismissal is permanent.
- Subjects that no longer exist are dropped on a read that knows what exists (``all(group,
  existing)``; see ``existing_in``); not while the index is still building.
- ``version`` counts changes in this process: the problems service caches its result on it.

Usage:
    store = Dismissals(DATA_DIR / DISMISSALS_FILE)
    await store.add(group_id, [dismissal("duplicate", id_b, id_a)])   # pairs are sorted for you
    await store.remove(group_id, [dismissal("duplicate", id_a, id_b)])
    kept = await store.all(group_id, existing_in(index))
"""

from __future__ import annotations

import asyncio
import json
import os
from collections.abc import Collection, Iterable
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Literal

from loguru import logger

if TYPE_CHECKING:
    from homebox_companion.search import SearchIndex

DISMISSALS_FILE = "dismissals.json"
"""The store's file name in the companion's data directory."""
FILE_VERSION = 1

type Domain = Literal["item", "tag", "location", "asset_id"]


@dataclass(frozen=True, slots=True)
class Shape:
    """What a kind's subject is: ``size`` ids (1, or 2 for a pair) of ``domain``."""

    size: int
    domain: Domain


KINDS: dict[str, Shape] = {
    # item problems: one item
    "no_photo": Shape(1, "item"),
    "not_tagged": Shape(1, "item"),
    "vague_name": Shape(1, "item"),
    "catch_all": Shape(1, "item"),
    # Likely duplicate groups: a pair of items
    "duplicate": Shape(2, "item"),
    # Shared asset ID: the number, e.g. "001-044"
    "shared_asset_id": Shape(1, "asset_id"),
    # Messy tags and locations: a pair of the set, or one unused Tag / empty location
    "messy_tag": Shape(2, "tag"),
    "unused_tag": Shape(1, "tag"),
    "messy_location": Shape(2, "location"),
    "empty_location": Shape(1, "location"),
}


@dataclass(frozen=True, slots=True)
class Dismissal:
    """One dismissal. Identity is ``(kind, subject)``; ``note`` is data (Vague name's name key)."""

    kind: str
    subject: tuple[str, ...]
    note: str = ""

    @property
    def key(self) -> tuple[str, tuple[str, ...]]:
        return (self.kind, self.subject)


def dismissal(kind: str, *subject: str, note: str = "") -> Dismissal:
    """A valid dismissal; a pair is sorted. ``ValueError`` for an unknown kind or the wrong subject."""
    shape = KINDS.get(kind)
    if shape is None:
        raise ValueError(f"Unknown dismissal kind: {kind!r}")
    if len(subject) != shape.size or not all(subject):
        raise ValueError(f"{kind} takes {shape.size} subject id(s), got {list(subject)!r}")
    if len(set(subject)) != len(subject):
        raise ValueError(f"{kind} needs two different ids, got {list(subject)!r}")
    return Dismissal(kind, tuple(sorted(subject)), note)


@dataclass(frozen=True, slots=True)
class Existing:
    """The ids a group has now, to prune against."""

    items: Collection[str] = ()
    tags: Collection[str] = ()
    locations: Collection[str] = ()

    def holds(self, entry: Dismissal) -> bool:
        match KINDS[entry.kind].domain:
            case "item":
                known = self.items
            case "tag":
                known = self.tags
            case "location":
                known = self.locations
            case "asset_id":
                return True
        return all(subject in known for subject in entry.subject)


def existing_in(index: SearchIndex) -> Existing | None:
    """What the index knows to exist, ``None`` while it is still building (it may not know everything yet)."""
    if index.status.building:
        return None
    return Existing(items=index.items.keys(), tags=index.tags.keys(), locations=index.locations.keys())


class Dismissals:
    """Every group's dismissals on disk."""

    def __init__(self, file: Path) -> None:
        self._file = file
        self._groups: dict[str, dict[tuple[str, tuple[str, ...]], Dismissal]] | None = None
        self._lock = asyncio.Lock()
        self.version = 0
        """Bumped by every change (add, remove, prune) made in this process."""

    async def all(self, group_id: str, existing: Existing | None = None) -> list[Dismissal]:
        """The group's dismissals in a stable order. With ``existing``, those whose subject is gone
        are dropped from the store first."""
        async with self._lock:
            entries = self._load().get(group_id, {})
            if existing is not None and (stale := [key for key, e in entries.items() if not existing.holds(e)]):
                for key in stale:
                    del entries[key]
                self._changed()
            return sorted(entries.values(), key=lambda e: (e.kind, e.subject))

    async def add(self, group_id: str, dismissals: Iterable[Dismissal]) -> None:
        """Store each dismissal (the same kind and subject is replaced: Vague name takes the newest note)."""
        async with self._lock:
            entries = self._load().setdefault(group_id, {})
            changed = False
            for entry in dismissals:
                if entries.get(entry.key) != entry:
                    entries[entry.key] = entry
                    changed = True
            if changed:
                self._changed()

    async def remove(self, group_id: str, dismissals: Iterable[Dismissal]) -> None:
        """Forget each dismissal by kind and subject (the note is ignored); unknown ones are skipped."""
        async with self._lock:
            entries = self._load().get(group_id, {})
            removed = [entries.pop(entry.key, None) for entry in dismissals]
            if any(removed):
                self._changed()

    def _changed(self) -> None:
        self.version += 1
        self._save(self._load())

    def _load(self) -> dict[str, dict[tuple[str, tuple[str, ...]], Dismissal]]:
        if self._groups is not None:
            return self._groups
        groups: dict[str, dict[tuple[str, tuple[str, ...]], Dismissal]] = {}
        try:
            data = json.loads(self._file.read_text(encoding="utf-8"))
            for group, rows in data["groups"].items():
                for row in rows:
                    try:
                        entry = dismissal(row["kind"], *row["subject"], note=row.get("note", ""))
                    except ValueError as e:
                        logger.warning(f"Dropping unreadable dismissal {row!r}: {e}")
                        continue
                    groups.setdefault(str(group), {})[entry.key] = entry
        except FileNotFoundError:
            pass
        except (ValueError, KeyError, TypeError, AttributeError) as e:
            logger.warning(f"Dismissals {self._file} are unreadable, starting empty: {e}")
            groups = {}
        self._groups = groups
        return groups

    def _save(self, groups: dict[str, dict[tuple[str, tuple[str, ...]], Dismissal]]) -> None:
        self._file.parent.mkdir(parents=True, exist_ok=True)
        body = {
            "version": FILE_VERSION,
            "groups": {
                group: [
                    {"kind": e.kind, "subject": list(e.subject), **({"note": e.note} if e.note else {})}
                    for e in sorted(entries.values(), key=lambda e: (e.kind, e.subject))
                ]
                for group, entries in groups.items()
                if entries
            },
        }
        tmp = self._file.with_suffix(".tmp")
        tmp.write_text(json.dumps(body, indent=1), encoding="utf-8")
        os.replace(tmp, self._file)
