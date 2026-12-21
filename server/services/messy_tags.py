"""Messy tags (spec #45, Cleanup; ticket #160): the finder the problems service plugs in.

Two Tags are **linked** when ``near_duplicates.linked`` says so (near-duplicate names, or names with
equal keys: "Power tools" and "power-tools"). Linked Tags form **sets** (connected components of two
or more). A Tag no item carries (a Gone item counts as carrying) that is in no set is an **Unused
tag** and stands alone. A dismissed pair is not a link; an Unused tag has its own dismissal. Under a
location scope Messy tags are hidden (``TagGroup.inside`` is empty). #162 reuses ``linked``.
"""

from __future__ import annotations

from collections import Counter, defaultdict
from collections.abc import Collection
from dataclasses import dataclass
from itertools import combinations

from homebox_companion.search import SearchIndex
from homebox_companion.search.near_duplicates import names_linked

__all__ = ["TagGroup", "TagMember", "messy_tags"]

KIND = "messy_tag"
UNUSED_KIND = "unused_tag"


@dataclass(frozen=True, slots=True)
class TagMember:
    tag_id: str
    name: str
    item_count: int
    """Items carrying it, Gone ones included."""


@dataclass(frozen=True, slots=True)
class TagGroup:
    """A set of Tags (reason ``name``) or one Unused tag (reason ``unused``). ``id``: the smallest Tag id."""

    id: str
    members: tuple[TagMember, ...]
    reasons: tuple[str, ...]
    kind: str = KIND

    @property
    def inside(self) -> frozenset[str]:
        return frozenset()


def messy_tags(index: SearchIndex, held: Collection[tuple[str, tuple[str, ...]]]) -> list[TagGroup]:
    """The open sets and Unused tags, by their first member's name. ``held``: dismissal keys."""
    counts = Counter(tag_id for item in index.items.values() for tag_id in item.tag_ids if tag_id in index.tags)
    names = index.tags
    parent: dict[str, str] = {}

    def find(a: str) -> str:
        parent.setdefault(a, a)
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    for a, b in combinations(sorted(names), 2):
        if (KIND, (a, b)) not in held and names_linked(names[a], names[b]):
            parent[find(a)] = find(b)
    sets: dict[str, list[str]] = defaultdict(list)
    for tag_id in parent:
        sets[find(tag_id)].append(tag_id)

    def members(ids: list[str]) -> tuple[TagMember, ...]:
        ordered = sorted(ids, key=lambda i: (names[i].casefold(), i))
        return tuple(TagMember(i, names[i], counts[i]) for i in ordered)

    groups = [TagGroup(min(ids), members(ids), ("name",)) for ids in sets.values() if len(ids) > 1]
    grouped = {i for ids in sets.values() if len(ids) > 1 for i in ids}
    groups += [
        TagGroup(tag_id, members([tag_id]), ("unused",))
        for tag_id in names
        if counts[tag_id] == 0 and tag_id not in grouped and (UNUSED_KIND, (tag_id,)) not in held
    ]
    return sorted(groups, key=lambda g: (g.members[0].name.casefold(), g.id))
