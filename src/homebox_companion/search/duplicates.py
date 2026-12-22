"""Likely duplicate candidates for a Quick-add draft (spec #42, Likely duplicate check; ticket #107).

Before a draft is saved, ``likely_duplicates`` looks up the items it may already be, in the search
index (gone items included), for three reasons:

- **barcode**: the draft's product barcode equals the item's ``Barcode`` custom field exactly;
- **serial**: the serials are equal without case, spaces or dashes (``serial_key``);
- **name**: the item is a hit of the Search call (``query.search``) for the draft's name and its
  name is at least ``threshold`` similar to it (``name_similarity``).

An item matching for several reasons appears once with all of them. At most ``MAX_CANDIDATES``
come back: the strongest reason first (barcode, serial, name), then more reasons, then the more
similar name, items that aren't gone before gone ones.

**Name similarity** is rapidfuzz's ``token_sort_ratio`` over the folded names, not the
``token_set_ratio`` the spec first named: the threshold probe (tests/test_duplicates_probe_live.py)
found that token-set scores 100 whenever one name's words are a subset of the other's, so
"Bosch drill" vs "Bosch drill bits" and "USB-C Kabel" vs "USB-C Kabel 2m" can't be told from a
real duplicate at any threshold. Token-sort keeps word order and case out (100 for "drill,
Bosch") and lets the extra word count (81.5 and 88). ``DEFAULT_NAME_THRESHOLD`` comes from that probe.
"""

from __future__ import annotations

import re
from collections.abc import Iterator, Mapping, Sequence
from dataclasses import dataclass
from itertools import combinations
from typing import Literal

from rapidfuzz import fuzz, process, utils

from ..core.config import DEFAULT_NAME_THRESHOLD
from .index import SearchIndex
from .matching import BARCODE_FIELD, fold
from .query import SearchQuery, search
from .records import IndexedItem

MAX_CANDIDATES = 3
IN_LIST_NAME_THRESHOLD = 95
"""Similar name between two cards of one onboarding list. Stricter than Quick-add's 90: the
doubled-shelf probe (tests/test_batch_duplicates_probe_live.py, synthetic names) found that at 90
the look-alike cables of one shelf flag each other ("USB-C Cable 1m" / "2m" 93, "Extension Cord
5m" / "10m" 91); 95 keeps the one-typo and reordered doubles and leaves only AA / AAA (96).
The value rests on those synthetic names: it has not been re-checked on names the AI wrote from a
real shelf photographed twice, and it ignores ``HBC_DUPLICATE_NAME_THRESHOLD`` on purpose."""
NAME_HITS = 200
"""Search hits whose names are compared: name matches rank first, so this reaches far past any
name that could be similar enough, gone items (ranked last) included."""

_SERIAL_NOISE = re.compile(r"[\s-]+")
_REASON_ORDER = ("barcode", "serial", "name")

type Reason = Literal["barcode", "serial", "name"]


@dataclass(frozen=True, slots=True)
class Draft:
    """What the duplicate check reads off a draft; ``""`` when not filled."""

    name: str = ""
    serial: str = ""
    barcode: str = ""


@dataclass(frozen=True, slots=True)
class Candidate:
    """An item the draft may already be. ``reasons`` in the order barcode, serial, name;
    ``similarity``: ``name_similarity`` of the two names (also when the name is no reason)."""

    item: IndexedItem
    reasons: tuple[Reason, ...]
    similarity: float


def serial_key(serial: str) -> str:
    """A serial as the check compares it: without case, spaces or dashes (``AB-12 34x`` → ``ab1234x``)."""
    return _SERIAL_NOISE.sub("", serial).casefold()


def _name_key(name: str) -> str:
    return utils.default_process(fold(name))


def name_similarity(a: str, b: str) -> float:
    """How alike two names are, 0 to 100, ignoring case, accents, punctuation and word order."""
    return fuzz.token_sort_ratio(_name_key(a), _name_key(b))


def similar_name_pairs(
    names: Mapping[str, str], threshold: float = DEFAULT_NAME_THRESHOLD
) -> Iterator[tuple[str, str]]:
    """Every pair of ids (sorted, each once) whose names are at least ``threshold`` alike by
    ``name_similarity``. The all-pairs scan behind Cleanup's groups: names are folded once and equal
    names compared once, so ``likely_duplicates``' per-draft search is not repeated per item."""
    by_key: dict[str, list[str]] = {}
    for item_id, name in names.items():
        key = _name_key(name)
        if key:
            by_key.setdefault(key, []).append(item_id)
    keys = list(by_key)
    for i, key in enumerate(keys):
        ids = by_key[key]
        yield from combinations(sorted(ids), 2)
        others = keys[i + 1 :]
        for _, _, at in process.extract(key, others, scorer=fuzz.token_sort_ratio, score_cutoff=threshold, limit=None):
            for a in ids:
                for b in by_key[others[at]]:
                    yield (a, b) if a < b else (b, a)


def _reasons(*, barcode: bool, serial: bool, name: bool) -> tuple[Reason, ...]:
    """The reasons that hold, in the order barcode, serial, name."""
    return tuple(r for r, holds in zip(_REASON_ORDER, (barcode, serial, name), strict=True) if holds)


def _similar_names(index: SearchIndex, name: str, threshold: float) -> set[str]:
    if not name.strip():
        return set()
    hits = search(index, SearchQuery(q=name, limit=NAME_HITS)).hits
    return {hit.item.id for hit in hits if name_similarity(name, hit.item.name) >= threshold}


def likely_duplicates(
    index: SearchIndex, draft: Draft, *, threshold: float = DEFAULT_NAME_THRESHOLD
) -> list[Candidate]:
    """The draft's likely duplicates in ``index``, best first (see the module docstring)."""
    barcode = draft.barcode.strip()
    serial = serial_key(draft.serial)
    similar = _similar_names(index, draft.name, threshold)
    found: list[Candidate] = []
    for item in index.items.values():
        reasons = _reasons(
            barcode=bool(barcode) and item.field(BARCODE_FIELD) == barcode,
            serial=bool(serial) and serial_key(item.serial) == serial,
            name=item.id in similar,
        )
        if reasons:
            found.append(Candidate(item, reasons, name_similarity(draft.name, item.name)))
    found.sort(
        key=lambda c: (_REASON_ORDER.index(c.reasons[0]), -len(c.reasons), -c.similarity, c.item.gone, c.item.name)
    )
    return found[:MAX_CANDIDATES]


def in_list_matches(
    cards: Sequence[tuple[str, Draft]], *, threshold: float = IN_LIST_NAME_THRESHOLD
) -> dict[str, list[tuple[str, tuple[Reason, ...]]]]:
    """The cards of one list that look alike (onboarding's Likely duplicates against another card).

    Same rules as ``likely_duplicates`` (barcode exactly, serial without case, spaces or dashes,
    name at least ``threshold`` by ``name_similarity``), without the Search gate: both sides are in
    the list. A pair is reported once, on the later card in list order, as ``(earlier card id,
    reasons)``; each card's matches come in list order. Cards without a match are left out."""
    found: dict[str, list[tuple[str, tuple[Reason, ...]]]] = {}
    for later, (card_id, draft) in enumerate(cards):
        barcode = draft.barcode.strip()
        serial = serial_key(draft.serial)
        for earlier_id, other in cards[:later]:
            reasons = _reasons(
                barcode=bool(barcode) and other.barcode.strip() == barcode,
                serial=bool(serial) and serial_key(other.serial) == serial,
                name=bool(draft.name.strip() and other.name.strip())
                and name_similarity(draft.name, other.name) >= threshold,
            )
            if reasons:
                found.setdefault(card_id, []).append((earlier_id, reasons))
    return found
