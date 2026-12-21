"""Messy locations (spec #45, Cleanup; ticket #162): the finder the problems service plugs in.

Two kinds of problem, both answered as groups of location ids:

- a **set**: **sibling** locations (same parent, or all Rooms) whose names the near-duplicate rule
  links (``search.near_duplicates``, the tag picker's rule); "Box 3" under two shelves is no set.
  A dismissed pair (``messy_location``) is not a link, so a set splits like a duplicate group.
- an **empty location**: no items (gone ones count, container items too) and no sub-locations. A
  Catch-all location is never empty here. A dismissal (``empty_location``) hides it.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Collection
from dataclasses import dataclass

from homebox_companion.search import SearchIndex
from homebox_companion.search.near_duplicates import name_sets
from homebox_companion.search.places import place_facts

__all__ = ["LocationGroup", "messy_locations"]


@dataclass(frozen=True, slots=True)
class LocationGroup:
    """``members``: location ids by (name, id). ``reason``: ``name`` (a set) or ``empty``.
    ``id``: the smallest member id (the route subject)."""

    id: str
    members: tuple[str, ...]
    reason: str


def messy_locations(
    index: SearchIndex, flagged: Collection[str], held: Collection[tuple[str, tuple[str, ...]]]
) -> list[LocationGroup]:
    """The open sets and empty locations, ordered by their first member's name. ``held``: the
    dismissals' ``(kind, subject)`` keys."""
    pairs = {subject for kind, subject in held if kind == "messy_location"}
    empties = {subject[0] for kind, subject in held if kind == "empty_location"}
    groups = [LocationGroup(min(ids), ids, "name") for ids in _sets(index, pairs)]
    facts = place_facts(index, flagged)
    parents = {location.parent_id for location in index.locations.values()}
    for location_id, fact in facts.items():
        if (
            location_id in flagged
            or location_id in empties
            or location_id in parents
            or fact.nested_count
            or fact.gone_count
        ):
            continue
        groups.append(LocationGroup(location_id, (location_id,), "empty"))
    return sorted(groups, key=lambda g: (index.locations[g.members[0]].name.casefold(), g.id))


def _sets(index: SearchIndex, pairs: Collection[tuple[str, ...]]) -> list[tuple[str, ...]]:
    siblings: dict[str | None, dict[str, str]] = defaultdict(dict)
    for location in index.locations.values():
        siblings[location.parent_id][location.id] = location.name
    return [ids for names in siblings.values() for ids in name_sets(names, pairs)]
