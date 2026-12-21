"""Likely duplicate groups (spec #45, Cleanup; ticket #156): the finder the problems service plugs in.

Two items are **linked** when they share a ``Barcode``, share a serial (``serial_key``: no case,
spaces or dashes) or their names reach Quick-add's threshold (``similar_name_pairs``, the same
``name_similarity`` as the draft check). Linked items form **groups** (connected components of two
or more). A Gone item is never a member; a lent one is. A **dismissed pair is not a link**, so a
group splits once the pairs between its halves are dismissed, and a new look-alike forms new
links that are not dismissed.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Collection, Iterator
from dataclasses import dataclass
from itertools import combinations

from homebox_companion.search import SearchIndex
from homebox_companion.search.duplicates import serial_key, similar_name_pairs
from homebox_companion.search.matching import BARCODE_FIELD

__all__ = ["DuplicateGroup", "duplicate_groups"]

REASON_ORDER = ("barcode", "serial", "name")


@dataclass(frozen=True, slots=True)
class DuplicateGroup:
    """``members``: item ids by (name, id). ``reasons``: why the group exists, in the order barcode,
    serial, name. ``id``: the smallest member id (the route subject)."""

    id: str
    members: tuple[str, ...]
    reasons: tuple[str, ...]


def _links(index: SearchIndex, threshold: float) -> Iterator[tuple[str, tuple[str, str]]]:
    """Every (reason, sorted pair) among the items that are not Gone."""
    items = [item for item in index.items.values() if not item.gone]
    for reason, key_of in (
        ("barcode", lambda item: (item.field(BARCODE_FIELD) or "").strip()),
        ("serial", lambda item: serial_key(item.serial)),
    ):
        buckets: dict[str, list[str]] = defaultdict(list)
        for item in items:
            if key := key_of(item):
                buckets[key].append(item.id)
        for ids in buckets.values():
            for pair in combinations(sorted(ids), 2):
                yield reason, pair
    for pair in similar_name_pairs({item.id: item.name for item in items}, threshold):
        yield "name", pair


def duplicate_groups(
    index: SearchIndex, dismissed_pairs: Collection[tuple[str, ...]], threshold: float
) -> list[DuplicateGroup]:
    """The groups, ordered by their first member's name. ``dismissed_pairs``: sorted id pairs."""
    parent: dict[str, str] = {}

    def find(a: str) -> str:
        parent.setdefault(a, a)
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    links: list[tuple[str, tuple[str, str]]] = [
        (reason, pair) for reason, pair in _links(index, threshold) if pair not in dismissed_pairs
    ]
    for _, (a, b) in links:
        parent[find(a)] = find(b)
    members: dict[str, set[str]] = defaultdict(set)
    reasons: dict[str, set[str]] = defaultdict(set)
    for reason, (a, b) in links:
        root = find(a)
        members[root].update((a, b))
        reasons[root].add(reason)
    groups = []
    for root, ids in members.items():
        ordered = sorted(ids, key=lambda i: (index.items[i].name.casefold(), i))
        why = tuple(r for r in REASON_ORDER if r in reasons[root])
        groups.append(DuplicateGroup(min(ids), tuple(ordered), why))
    return sorted(groups, key=lambda g: (index.items[g.members[0]].name.casefold(), g.id))
