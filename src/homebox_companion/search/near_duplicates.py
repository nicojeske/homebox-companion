"""The near-duplicate name rule (spec #40 Tag picker, spec #45 Messy tags and locations).

Python twin of ``frontend/src/lib/utils/tagMatch.ts`` (``matchKey``, ``isNearDuplicate``); the
shared case table is ``frontend/src/lib/utils/nearDuplicateCases.json``. Pure functions over names.

- ``match_key``: lower-case, ``- _ . , /`` and ``&`` dropped, spaces gone.
- ``is_near_duplicate``: two *different* keys that are plural apart ("Cable"/"Cables") or, both
  5+ characters, within an edit distance of 2.
- ``names_linked``: ``is_near_duplicate`` or **equal keys** ("Power tools"/"power-tools"): what
  links names into a set.
- ``name_sets``: the sets (connected components of two or more) of a name map, minus dismissed pairs.
"""

from __future__ import annotations

import re
from collections import defaultdict
from collections.abc import Collection, Mapping

from rapidfuzz.distance import Levenshtein

__all__ = ["is_near_duplicate", "match_key", "name_sets", "names_linked"]

MAX_DISTANCE = 2
MIN_LENGTH_FOR_DISTANCE = 5
_PUNCTUATION = re.compile(r"[-_.,/&]")


def match_key(name: str) -> str:
    """What two names are compared by: lower-cased, punctuation and spaces removed."""
    return re.sub(r"\s+", "", _PUNCTUATION.sub("", name.lower()))


def _plural_apart(a: str, b: str) -> bool:
    short, long = (a, b) if len(a) <= len(b) else (b, a)
    return len(short) >= 2 and long in (f"{short}s", f"{short}es")


def is_near_duplicate(a: str, b: str) -> bool:
    """Two different names that are close enough to be probably the same thing."""
    key_a, key_b = match_key(a), match_key(b)
    if not key_a or not key_b or key_a == key_b:
        return False
    if _plural_apart(key_a, key_b):
        return True
    return (
        len(key_a) >= MIN_LENGTH_FOR_DISTANCE
        and len(key_b) >= MIN_LENGTH_FOR_DISTANCE
        and Levenshtein.distance(key_a, key_b) <= MAX_DISTANCE
    )


def names_linked(a: str, b: str) -> bool:
    """Near duplicates, or the same key (an empty key links nothing)."""
    key = match_key(a)
    return bool(key) and (key == match_key(b) or is_near_duplicate(a, b))


def name_sets(names: Mapping[str, str], dismissed: Collection[tuple[str, ...]] = ()) -> list[tuple[str, ...]]:
    """The sets of ids whose names the rule links (connected components of two or more).

    ``dismissed``: sorted id pairs that are not links, so a set splits once the pairs between its
    halves are dismissed. Members are sorted by (name, id), sets by their first member.
    """
    order = sorted(names, key=lambda i: (names[i].casefold(), i))
    parent = {i: i for i in order}

    def find(a: str) -> str:
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    for n, a in enumerate(order):
        for b in order[n + 1 :]:
            if tuple(sorted((a, b))) not in dismissed and names_linked(names[a], names[b]):
                parent[find(a)] = find(b)
    sets: dict[str, list[str]] = defaultdict(list)
    for i in order:
        sets[find(i)].append(i)
    return [tuple(ids) for ids in sets.values() if len(ids) > 1]
