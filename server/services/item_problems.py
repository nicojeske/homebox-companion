"""The item problems check (spec #42, Quick-add; ticket #106): one item's open **Data-quality
problems**, as hints. Nothing here blocks saving.

- ``no_photo``: the item has no image attachment (the index holds the primary photo's id);
- ``not_tagged``: its asset ID is not in the tag range (``is_tagged``): automatic, or 999-000 and up;
- ``vague_name``: simple rules, no AI (``vague_reason``), or another item that is not Gone has the
  same name;
- ``catch_all``: it is in a Catch-all location or anywhere below one (the flag is inherited downwards);
  ``catch_all_place`` names the flagged location.

A Gone item has no problems. ``item_problems`` is the one entry point; Locations adds Catch-all
location here, and Cleanup and the item page call it too.
"""

from __future__ import annotations

import re
from collections import Counter
from collections.abc import Collection
from dataclasses import dataclass
from typing import Literal

from homebox_companion.search import SearchIndex
from homebox_companion.search.matching import fold
from homebox_companion.search.records import IndexedItem, IndexedLocation

from .asset_ids import is_tagged

__all__ = [
    "ITEM_PROBLEMS",
    "Finding",
    "ItemProblem",
    "VagueReason",
    "catch_all_place",
    "item_findings",
    "item_problems",
    "name_counts",
    "name_key",
    "vague_reason",
]

type ItemProblem = Literal["no_photo", "not_tagged", "vague_name", "catch_all"]
ITEM_PROBLEMS: tuple[ItemProblem, ...] = ("no_photo", "not_tagged", "vague_name", "catch_all")
"""The item kinds, in the order ``item_problems`` returns them."""

PLACEHOLDER_WORDS = frozenset(
    {"item", "items", "new", "neu", "neue", "neues", "test", "unknown", "unbekannt", "misc", "sonstiges"}
)
"""Folded words a name holds in place of a real one: "Item 3", "Neu 2", "Test"."""

GENERIC_WORDS = frozenset(
    {
        # generic things (English, German)
        "thing", "things", "stuff", "object", "ding", "dinge", "sache", "sachen", "zeug", "kram", "teil", "teile",
        "part", "parts", "box", "boxes", "karton", "kartons", "kiste", "kisten", "cable", "cables", "kabel",
        "tool", "tools", "werkzeug", "bag", "tasche", "case", "etui", "bottle", "flasche", "book", "buch",
        "charger", "ladegerat", "adapter", "device", "gerat", "gadget", "cord", "wire", "draht", "rope", "seil",
    }
)  # fmt: skip
"""Folded words that name a kind of thing but not which one. A name made only of these (and numbers)
is vague: "Kabel", "Cable", "Item 3", "Neu 2", "Box Karton"."""

_WORD = re.compile(r"[^\W_]+")
_NUMBER = re.compile(r"\d+")


def _words(name: str) -> list[str]:
    return _WORD.findall(fold(name))


def name_key(name: str) -> str:
    """A name's folded words joined by one space: what "the same name" means (case, accents, spacing, punctuation)."""
    return " ".join(_words(name))


@dataclass(frozen=True, slots=True)
class VagueReason:
    """Why a name is vague. ``kind``: ``placeholder``, ``generic_word``, ``shared`` or ``one_word``;
    ``text`` is how a row says it; ``shared_with`` counts the other items with the name (``shared`` only)."""

    kind: Literal["placeholder", "generic_word", "shared", "one_word"]
    text: str
    shared_with: int = 0


def vague_reason(name: str, shared_with: int = 0) -> VagueReason | None:
    """The first reason that applies, or ``None`` for a fine name: placeholder, then generic word
    (a name of only generic words and numbers), then shared with ``shared_with`` other items that
    are not Gone, then one word."""
    words = _words(name)
    plain = [word for word in words if not _NUMBER.fullmatch(word)]
    if plain and all(word in PLACEHOLDER_WORDS for word in plain):
        return VagueReason("placeholder", "placeholder")
    if plain and all(word in GENERIC_WORDS or word in PLACEHOLDER_WORDS for word in plain):
        return VagueReason("generic_word", "generic word")
    if shared_with:
        return VagueReason(
            "shared", f"shared with {shared_with} {'item' if shared_with == 1 else 'items'}", shared_with
        )
    if len(words) <= 1:
        return VagueReason("one_word", "one word")
    return None


def name_counts(index: SearchIndex) -> Counter[str]:
    """How many items that are not Gone carry each name key, for one pass over the index."""
    return Counter(name_key(item.name) for item in index.items.values() if not item.gone)


def catch_all_place(index: SearchIndex, item: IndexedItem, catch_all: Collection[str]) -> IndexedLocation | None:
    """The nearest Catch-all location the item is in or below (``catch_all``: the flagged ids), if any."""
    path = index.location_path(index.location_of(item))
    return next((place for place in reversed(path) if place.id in catch_all), None)


@dataclass(frozen=True, slots=True)
class Finding:
    """One open problem of one item; ``reason`` is set for Vague name."""

    kind: ItemProblem
    reason: VagueReason | None = None


def item_findings(
    index: SearchIndex, item: IndexedItem, catch_all: Collection[str], names: Counter[str]
) -> list[Finding]:
    """The open problems of ``item`` in ``ITEM_PROBLEMS`` order. ``catch_all``: the group's flagged
    location ids; ``names``: ``name_counts(index)``. A Gone item has none."""
    if item.gone:
        return []
    findings: list[Finding] = []
    if not item.image_id:
        findings.append(Finding("no_photo"))
    if not is_tagged(item.asset_id):
        findings.append(Finding("not_tagged"))
    if reason := vague_reason(item.name, names[name_key(item.name)] - 1):
        findings.append(Finding("vague_name", reason))
    if catch_all and catch_all_place(index, item, catch_all):
        findings.append(Finding("catch_all"))
    return findings


def item_problems(index: SearchIndex, item: IndexedItem, catch_all: Collection[str] = ()) -> list[ItemProblem]:
    """The kinds of ``item``'s open problems (``item_findings``), before any dismissal."""
    return [finding.kind for finding in item_findings(index, item, catch_all, name_counts(index))]
