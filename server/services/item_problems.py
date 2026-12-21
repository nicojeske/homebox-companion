"""The item problems check (spec #42, Quick-add; ticket #106): one item's open **Data-quality
problems**, as hints. Nothing here blocks saving.

- ``no_photo``: the item has no image attachment (the index holds the primary photo's id);
- ``not_tagged``: its asset ID is not in the tag range (``is_tagged``): automatic, or 999-000 and up;
- ``vague_name``: simple rules, no AI (``is_vague_name``), or another item that is not Gone has the
  same name;
- ``catch_all``: it is in a Catch-all location or anywhere below one (the flag is inherited downwards);
  ``catch_all_place`` names the flagged location.

A Gone item has no problems. ``item_problems`` is the one entry point; Locations adds Catch-all
location here, and Cleanup and the item page call it too.
"""

from __future__ import annotations

import re
from collections.abc import Collection
from typing import Literal

from homebox_companion.search import SearchIndex
from homebox_companion.search.matching import fold
from homebox_companion.search.records import IndexedItem, IndexedLocation

from .asset_ids import is_tagged

__all__ = ["ItemProblem", "catch_all_place", "is_vague_name", "item_problems"]

type ItemProblem = Literal["no_photo", "not_tagged", "vague_name", "catch_all"]

GENERIC_WORDS = frozenset(
    {
        # placeholders
        "item", "items", "new", "neu", "neue", "neues", "test", "unknown", "unbekannt", "misc", "sonstiges",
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


def _name_key(name: str) -> str:
    return " ".join(_words(name))


def is_vague_name(name: str) -> bool:
    """Whether a name alone is vague: one word, or only generic words and numbers."""
    words = _words(name)
    if len(words) <= 1:
        return True
    return all(word in GENERIC_WORDS or _NUMBER.fullmatch(word) for word in words)


def _shares_name(index: SearchIndex, item: IndexedItem) -> bool:
    key = _name_key(item.name)
    return any(
        other.id != item.id and not other.gone and _name_key(other.name) == key for other in index.items.values()
    )


def catch_all_place(index: SearchIndex, item: IndexedItem, catch_all: Collection[str]) -> IndexedLocation | None:
    """The nearest Catch-all location the item is in or below (``catch_all``: the flagged ids), if any."""
    path = index.location_path(index.location_of(item))
    return next((place for place in reversed(path) if place.id in catch_all), None)


def item_problems(index: SearchIndex, item: IndexedItem, catch_all: Collection[str] = ()) -> list[ItemProblem]:
    """The open problems of ``item`` in ``index``: ``no_photo``, ``not_tagged``, ``vague_name``,
    ``catch_all``, in that order. ``catch_all``: the group's flagged location ids. A Gone item has none."""
    if item.gone:
        return []
    problems: list[ItemProblem] = []
    if not item.image_id:
        problems.append("no_photo")
    if not is_tagged(item.asset_id):
        problems.append("not_tagged")
    if is_vague_name(item.name) or _shares_name(index, item):
        problems.append("vague_name")
    if catch_all and catch_all_place(index, item, catch_all):
        problems.append("catch_all")
    return problems
