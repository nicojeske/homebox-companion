"""The Borrower list (spec #40, Borrowers list): who items have been lent to, shared by every device.

One JSON file in the companion's data directory (beside ``settings.yaml``). Every Lend adds the
name; the first read seeds the list from Homebox's current ``Lent to`` values. Suggestions are
the names containing what was typed (case-insensitive), most recently used first; seeded names
have no "last used" time and rank after the used ones. A typed name equal to a known one apart
from case and spaces is saved with the known spelling (``resolve``; ``borrower_key`` is the rule). Removing a name
only drops it from the list: items lent to it keep it, and it is not seeded again.
"""

from __future__ import annotations

import asyncio
import json
import os
import time
from collections.abc import Awaitable, Callable
from pathlib import Path
from typing import TYPE_CHECKING, Any

from loguru import logger

from server.services.companion_fields import LENT_TO_FIELD

if TYPE_CHECKING:
    from homebox_companion import HomeboxClient

BORROWERS_FILE = "borrowers.json"
"""The list's file name in the companion's data directory."""
FILE_VERSION = 1

type Seed = Callable[[], Awaitable[list[str]]]
"""Homebox's current ``Lent to`` values, raw (no trimming, case folding or dedupe)."""


def clean_name(name: str) -> str:
    """A Borrower name as it is written: trimmed, runs of spaces collapsed to one."""
    return " ".join(name.split())


def borrower_key(name: str) -> str:
    """What makes two Borrower names the same person: the clean name, case-folded (``casefold``,
    so "Straße" and "STRASSE" match). The one rule for the list, the spelling rule and Lend's
    "same borrower keeps Lent since"."""
    return clean_name(name).casefold()


def lent_to_values(client: HomeboxClient, token: str) -> Seed:
    """The seed: Homebox's current ``Lent to`` values, asked for only when the list needs them."""

    async def values() -> list[str]:
        return await client.get_field_values(token, LENT_TO_FIELD)

    return values


class Borrowers:
    """The Borrower list on disk.

    Usage:
        borrowers = Borrowers(DATA_DIR / BORROWERS_FILE)
        name = await borrowers.resolve("jonas", seed)  # "Jonas" when that is the known spelling
        await borrowers.record(name, seed)
        await borrowers.suggest("jo", seed)
    """

    def __init__(self, file: Path, *, clock: Callable[[], float] = time.time) -> None:
        self._file = file
        self._clock = clock
        self._entries: list[dict[str, Any]] | None = None
        self._lock = asyncio.Lock()

    async def suggest(self, typed: str, seed: Seed | None = None) -> list[str]:
        """Names containing ``typed`` (case-insensitive; all when blank), most recently used first."""
        async with self._lock:
            entries = await self._load(seed)
        needle = borrower_key(typed)
        found = [e for e in entries if needle in borrower_key(e["name"])]
        found.sort(key=lambda e: (e["used"] is None, -(e["used"] or 0), e["name"].casefold()))
        return [e["name"] for e in found]

    async def resolve(self, name: str, seed: Seed | None = None) -> str:
        """``name`` trimmed, in the known spelling when the list has it apart from case and spaces."""
        cleaned = clean_name(name)
        async with self._lock:
            entries = await self._load(seed)
        for entry in entries:
            if borrower_key(entry["name"]) == borrower_key(cleaned):
                return entry["name"]
        return cleaned

    async def record(self, name: str, seed: Seed | None = None) -> None:
        """Add ``name`` (or move it to the top: used now)."""
        cleaned = clean_name(name)
        if not cleaned:
            return
        async with self._lock:
            entries = await self._load(seed)
            for entry in entries:
                if borrower_key(entry["name"]) == borrower_key(cleaned):
                    entry["used"] = self._clock()
                    break
            else:
                entries.append({"name": cleaned, "used": self._clock()})
            self._save(entries)

    async def remove(self, name: str, seed: Seed | None = None) -> None:
        """Drop ``name`` from the list (case-insensitive); a name that is not there is ignored."""
        key = borrower_key(name)
        async with self._lock:
            entries = await self._load(seed)
            kept = [e for e in entries if borrower_key(e["name"]) != key]
            if len(kept) != len(entries):
                entries[:] = kept
                self._save(entries)

    # --- file ---------------------------------------------------------------

    async def _load(self, seed: Seed | None) -> list[dict[str, Any]]:
        if self._entries is not None:
            return self._entries
        try:
            data = json.loads(self._file.read_text(encoding="utf-8"))
            self._entries = [{"name": str(e["name"]), "used": e.get("used")} for e in data["borrowers"]]
            return self._entries
        except FileNotFoundError:
            pass
        except (ValueError, KeyError, TypeError) as e:
            logger.warning(f"Borrower list {self._file} is unreadable, seeding again: {e}")
        entries = await self._seeded(seed)
        if entries is None:
            return []  # Homebox could not be asked: nothing is kept, so the next read tries again.
        self._entries = entries
        self._save(entries)
        return entries

    async def _seeded(self, seed: Seed | None) -> list[dict[str, Any]] | None:
        if seed is None:
            return []
        try:
            raw = await seed()
        except Exception as e:  # noqa: BLE001 - any failure leaves the list for the next read
            logger.warning(f"Could not seed the Borrower list from Homebox: {e}")
            return None
        seen: dict[str, dict[str, Any]] = {}
        for value in raw:
            name = clean_name(value)
            if name:
                seen.setdefault(borrower_key(name), {"name": name, "used": None})
        return list(seen.values())

    def _save(self, entries: list[dict[str, Any]]) -> None:
        self._file.parent.mkdir(parents=True, exist_ok=True)
        tmp = self._file.with_suffix(".tmp")
        tmp.write_text(json.dumps({"version": FILE_VERSION, "borrowers": entries}, indent=1), encoding="utf-8")
        os.replace(tmp, self._file)
