"""The problems service (spec #45, Cleanup; ticket #147): every open **Data-quality problem** of a
Homebox group, computed from its Search index, the Catch-all set and the Dismissals.

Item kinds today (``ITEM_PROBLEMS``, rules in ``item_problems.py``): No photo, Not tagged, Vague
name, In a catch-all. Desk kinds are **groups** (``Group``, ``Cleanup.groups``): Likely duplicate
(finder in ``duplicate_groups.py``). A new group kind (Shared asset ID, Messy tags and locations)
plugs in as a finder that reads the index and the held dismissals and answers ``Group`` s, a kind
registered in ``dismissals.KINDS``, and one line in ``_build`` (``groups[kind] = ...``); the cache,
scope, counts (each group counts 1, under its kind) and Dismissals here stay as they are.

- ``Cleanup`` is the one entry point. It reads: ``overview`` (counts), ``rows``, ``item`` (one item's
  open and dismissed problems), ``dismissed``; and it is the only writer of Dismissals: ``dismiss``
  and ``restore`` (each takes a list, so bulk Dismiss and its Undo are one call).
- The unscoped result (a ``Snapshot``) is cached per group on ``(index.revision, flagged
  Catch-all ids, dismissals version)``: any index change, flag change or dismissal change rebuilds it.
  ``scope`` (a location id) filters a snapshot to everything inside, nested; it never rebuilds.
- Counts: each item problem counts 1, a Gone item has none (see ``item_problems``); the dismissed
  count is unscoped. A Vague name dismissal holds only while the item's name key is the one it was
  dismissed for; every other dismissal is permanent.
"""

from __future__ import annotations

import time
import weakref
from collections import Counter
from collections.abc import Awaitable, Callable, Iterable, Mapping
from dataclasses import dataclass, field, replace

from loguru import logger

from homebox_companion.core import config
from homebox_companion.search import SearchIndex
from homebox_companion.search.places import place_facts

from . import location_asset_ids as location_ids
from .catch_all import CatchAllLocations, flagged_in
from .dismissals import Dismissal, Dismissals, existing_in
from .duplicate_groups import duplicate_groups
from .item_problems import ITEM_PROBLEMS, Finding, ItemProblem, item_findings, name_counts, name_key
from .messy_locations import messy_locations
from .messy_tags import TagGroup, messy_tags
from .shared_asset_ids import shared_asset_ids

__all__ = [
    "GROUP_KINDS",
    "NO_ROOM",
    "Cleanup",
    "Group",
    "ItemState",
    "Member",
    "Overview",
    "PlaceMember",
    "ProblemRow",
    "RoomCount",
]

NO_ROOM = "none"
"""The ``room`` of items whose location chain reaches no Room (no location at all)."""
NO_ROOM_NAME = "No room"
GROUP_KINDS = ("duplicate", "location", "messy_tag", "shared_asset_id")
"""The kinds of ``Cleanup.groups`` (a desk kind's groups), by the server's name for them."""


@dataclass(frozen=True, slots=True)
class ProblemRow:
    """One item with one open problem, as a list shows it. ``path``: location and container names,
    Rooms first. ``reason`` / ``reason_kind``: Vague name only (``VagueReason``)."""

    kind: ItemProblem
    item_id: str
    name: str
    image_id: str | None
    asset_id: str
    path: tuple[str, ...]
    room_id: str | None
    room_name: str | None
    reason: str | None = None
    reason_kind: str | None = None
    shared_with: int = 0
    inside: frozenset[str] = frozenset()
    """Ids of the locations the item is in or below, for ``scope``."""


@dataclass(frozen=True, slots=True)
class Member:
    """One item of a group, as a list shows it (``ProblemRow``'s fields without a problem)."""

    item_id: str
    name: str
    image_id: str | None
    asset_id: str
    path: tuple[str, ...]
    room_id: str | None
    room_name: str | None
    inside: frozenset[str] = frozenset()
    is_location: bool = False
    """Shared asset ID holders only: the member is a location (``item_id`` is its id)."""
    gone: bool = False


@dataclass(frozen=True, slots=True)
class PlaceMember:
    """One location of a Messy locations group. ``path``: names, Rooms first, itself last.
    ``item_count``: items in it and below it (gone ones not), ``gone_count`` the gone ones,
    ``sub_count`` the locations directly under it."""

    id: str
    name: str
    path: tuple[str, ...]
    item_count: int
    gone_count: int
    sub_count: int
    inside: frozenset[str] = frozenset()


@dataclass(frozen=True, slots=True)
class Group:
    """One open group of a desk kind: ``id`` (the route subject, stable while the group stays the
    same), ``members`` (items) or ``places`` (locations) in list order, ``reasons`` why they are
    linked (kind specific, short codes)."""

    kind: str
    id: str
    members: tuple[Member, ...]
    reasons: tuple[str, ...] = ()
    places: tuple[PlaceMember, ...] = ()

    @property
    def inside(self) -> frozenset[str]:
        """Ids of the locations any member is in or below, for ``scope``."""
        return frozenset().union(*(member.inside for member in self.members), *(p.inside for p in self.places))


@dataclass(frozen=True, slots=True)
class RoomCount:
    id: str
    name: str
    count: int


@dataclass(frozen=True, slots=True)
class Overview:
    counts: dict[str, int]
    rooms: dict[str, list[RoomCount]]
    """Per kind, the Rooms with open problems of it (named Rooms by name, ``NO_ROOM`` last)."""
    dismissed: int
    building: bool
    """The index is still being built: counts may grow."""


@dataclass(frozen=True, slots=True)
class ItemState:
    """One item's problems: ``open`` as findings, ``dismissed`` as kinds, and the ids of the
    Likely duplicate group it is in (itself included; empty when in none)."""

    open: list[Finding] = field(default_factory=list)
    dismissed: list[ItemProblem] = field(default_factory=list)
    duplicate_group: tuple[str, ...] = ()
    shared_asset_id: str = ""
    """The tag number (``"000-044"``) it shares, open or dismissed, held by ``shared_with`` things."""
    shared_with: int = 0
    shared_dismissed: bool = False
    """Its shared number was dismissed (Leave it)."""


@dataclass(frozen=True, slots=True)
class Snapshot:
    """A group's unscoped result at one moment."""

    rows: dict[str, list[ProblemRow]]
    groups: dict[str, list[Group | TagGroup]]
    items: dict[str, ItemState]
    dismissed: list[Dismissal]


_caches: weakref.WeakKeyDictionary[Dismissals, dict[str, tuple[weakref.ref[SearchIndex], tuple, Snapshot]]] = (
    weakref.WeakKeyDictionary()
)
"""The newest snapshot per group, per store (a store belongs to one process-wide ``Cleanup``), with
the index it was built from: a different index object (a rebuilt one) never reads it."""


_LOCATION_IDS_TTL = 30.0
_location_ids: weakref.WeakKeyDictionary[
    Dismissals, dict[str, tuple[float, frozenset[str], int, Mapping[str, str]]]
] = weakref.WeakKeyDictionary()
"""The locations' asset IDs per group, with when they were read and which locations existed then. They
are read from Homebox (not in the index), and every item write rebuilds the snapshot: without this a
bulk run of N writes would read them N times. A new or deleted location reads them again at once;
otherwise they are up to ``_LOCATION_IDS_TTL`` seconds old (only a location's own tag changes them)."""


class Cleanup:
    """Usage:
    cleanup = Cleanup(dismissals, catch_all)
    overview = await cleanup.overview(index, scope=location_id)
    rows = await cleanup.rows(index, "no_photo", room=room_id)
    await cleanup.dismiss(index, [dismissal("no_photo", item_id)])
    """

    def __init__(
        self,
        dismissals: Dismissals,
        catch_all: CatchAllLocations,
        location_asset_ids: Callable[[], Awaitable[Mapping[str, str]]] | None = None,
    ) -> None:
        """``location_asset_ids``: reads ``{location id: asset ID}`` from Homebox (locations are not
        in the index); cached (see ``_location_ids``). Without it only items hold asset IDs."""
        self._dismissals = dismissals
        self._catch_all = catch_all
        self._location_asset_ids = location_asset_ids

    # -- reading -----------------------------------------------------------------------------

    async def overview(self, index: SearchIndex, scope: str | None = None) -> Overview:
        snapshot = await self._snapshot(index)
        counts: dict[str, int] = {}
        rooms: dict[str, list[RoomCount]] = {}
        for kind, rows in snapshot.rows.items():
            inside = _scoped(rows, scope)
            counts[kind] = len(inside)
            rooms[kind] = _room_counts(inside)
        for kind, groups in snapshot.groups.items():
            counts[kind] = len(_scoped(groups, scope))
        return Overview(counts, rooms, len(snapshot.dismissed), index.status.building)

    async def rows(
        self, index: SearchIndex, kind: str, *, room: str | None = None, scope: str | None = None
    ) -> list[ProblemRow]:
        """The open rows of ``kind`` (unknown kind: none), in the order of the index's item names;
        of one Room (``room`` an id or ``NO_ROOM``) and/or inside ``scope``."""
        rows = _scoped((await self._snapshot(index)).rows.get(kind, []), scope)
        if room is not None:
            rows = [row for row in rows if (row.room_id or NO_ROOM) == room]
        return rows

    async def item_rows(self, index: SearchIndex, scope: str | None = None) -> list[ProblemRow]:
        """The open rows of every item kind together (an item with 3 problems has 3), inside ``scope``."""
        snapshot = await self._snapshot(index)
        return [row for kind in ITEM_PROBLEMS for row in _scoped(snapshot.rows.get(kind, []), scope)]

    async def groups(self, index: SearchIndex, kind: str, *, scope: str | None = None) -> list[Group | TagGroup]:
        """The open groups of a desk ``kind`` (``GROUP_KINDS``; unknown kind: none) with a member
        inside ``scope`` (a location id, nested), in list order."""
        return _scoped((await self._snapshot(index)).groups.get(kind, []), scope)

    async def item(self, index: SearchIndex, item_id: str) -> ItemState | None:
        """The item's open and dismissed problems; ``None`` when the index lacks it."""
        if item_id not in index.items:
            return None
        return (await self._snapshot(index)).items.get(item_id, ItemState())

    async def dismissed(self, index: SearchIndex) -> list[Dismissal]:
        """The dismissals in effect, of every kind."""
        return (await self._snapshot(index)).dismissed

    # -- writing -----------------------------------------------------------------------------

    async def dismiss(self, index: SearchIndex, entries: Iterable[Dismissal]) -> None:
        """Store the dismissals (a Vague name one takes the item's current name key as its note)."""
        await self._dismissals.add(index.group_id, [_noted(index, entry) for entry in entries])

    async def restore(self, index: SearchIndex, entries: Iterable[Dismissal]) -> None:
        await self._dismissals.remove(index.group_id, entries)

    # -- computing ---------------------------------------------------------------------------

    async def _read_locations(self, index: SearchIndex) -> Mapping[str, str]:
        if self._location_asset_ids is None:
            return {}
        known = frozenset(index.locations)
        cached = _location_ids.setdefault(self._dismissals, {}).get(index.group_id)
        fresh = cached and cached[1] == known and cached[2] == location_ids.generation()
        if cached and fresh and time.monotonic() - cached[0] < _LOCATION_IDS_TTL:
            return cached[3]
        generation = location_ids.generation()
        try:
            found = await self._location_asset_ids()
        except Exception as e:  # noqa: BLE001 - a Homebox hiccup leaves location holders out until the next rebuild
            logger.warning(f"Could not read the locations' asset IDs for Shared asset ID: {e!r}")
            return {}
        _location_ids[self._dismissals][index.group_id] = (time.monotonic(), known, generation, found)
        return found

    async def _snapshot(self, index: SearchIndex) -> Snapshot:
        stored = await self._dismissals.all(index.group_id, existing_in(index))
        flagged = await flagged_in(self._catch_all, index)
        key = (index.revision, flagged, self._dismissals.version, config.settings.duplicate_name_threshold)
        cached = _caches.setdefault(self._dismissals, {}).get(index.group_id)
        if cached and cached[0]() is index and cached[1] == key:
            return cached[2]
        snapshot = _build(index, flagged, stored, await self._read_locations(index))
        _caches[self._dismissals][index.group_id] = (weakref.ref(index), key, snapshot)
        return snapshot


def _noted(index: SearchIndex, entry: Dismissal) -> Dismissal:
    if entry.kind != "vague_name":
        return entry
    item = index.items.get(entry.subject[0])
    return replace(entry, note=name_key(item.name) if item else "")


def _in_effect(index: SearchIndex, entry: Dismissal) -> bool:
    """A Vague name dismissal holds while the name key is the one it was given for; others always."""
    if entry.kind != "vague_name":
        return True
    item = index.items.get(entry.subject[0])
    return item is not None and name_key(item.name) == entry.note


def _build(
    index: SearchIndex, flagged: frozenset[str], stored: list[Dismissal], locations: Mapping[str, str]
) -> Snapshot:
    dismissed = [entry for entry in stored if _in_effect(index, entry)]
    held = {entry.key for entry in dismissed}
    names = name_counts(index)
    rows: dict[str, list[ProblemRow]] = {kind: [] for kind in ITEM_PROBLEMS}
    items: dict[str, ItemState] = {}
    for item in sorted(index.items.values(), key=lambda i: (i.name.casefold(), i.id)):
        state = ItemState()
        for finding in item_findings(index, item, flagged, names):
            if (finding.kind, (item.id,)) in held:
                state.dismissed.append(finding.kind)
            else:
                state.open.append(finding)
                rows[finding.kind].append(_row(index, item, finding))
        if state.open or state.dismissed:
            items[item.id] = state
    duplicates = _duplicate_groups(index, held)
    groups: dict[str, list[Group | TagGroup]] = {
        "duplicate": list(duplicates),
        "location": list(_location_groups(index, flagged, held)),
        "messy_tag": list(messy_tags(index, held)),
        "shared_asset_id": [],
    }
    for group in duplicates:
        ids = tuple(member.item_id for member in group.members)
        for member in ids:
            items[member] = replace(items.get(member, ItemState()), duplicate_group=ids)
    for asset_id, holders in shared_asset_ids(index, locations).items():
        is_dismissed = ("shared_asset_id", (asset_id,)) in held
        members = tuple(
            sorted(
                (_holder(index, h.id, h.is_location, asset_id) for h in holders),
                key=lambda m: (m.name.casefold(), m.item_id),
            )
        )
        if not is_dismissed:
            groups["shared_asset_id"].append(Group("shared_asset_id", asset_id, members))
        for member in members:
            if not member.is_location:
                items[member.item_id] = replace(
                    items.get(member.item_id, ItemState()),
                    shared_asset_id=asset_id,
                    shared_with=len(members),
                    shared_dismissed=is_dismissed,
                )
    return Snapshot(rows, groups, items, dismissed)


def _duplicate_groups(index: SearchIndex, held: set[tuple[str, tuple[str, ...]]]) -> list[Group]:
    pairs = {subject for kind, subject in held if kind == "duplicate"}
    found = duplicate_groups(index, pairs, config.settings.duplicate_name_threshold)
    return [
        Group("duplicate", g.id, tuple(_member(index, index.items[i]) for i in g.members), g.reasons) for g in found
    ]


def _holder(index: SearchIndex, holder_id: str, is_location: bool, asset_id: str) -> Member:
    """A holder of a shared asset ID as a list shows it."""
    if not is_location:
        return _member(index, index.items[holder_id])
    chain = index.location_path(holder_id)
    room = chain[0] if chain else None
    return Member(
        item_id=holder_id,
        name=index.locations[holder_id].name,
        image_id=None,
        asset_id=asset_id,
        path=tuple(place.name for place in chain[:-1]),
        room_id=room.id if room else None,
        room_name=room.name if room else None,
        inside=frozenset(place.id for place in chain),
        is_location=True,
    )


def _location_groups(
    index: SearchIndex, flagged: frozenset[str], held: set[tuple[str, tuple[str, ...]]]
) -> list[Group]:
    facts = place_facts(index, flagged)
    subs = Counter(location.parent_id for location in index.locations.values())

    def place(location_id: str) -> PlaceMember:
        fact = facts[location_id]
        return PlaceMember(
            id=location_id,
            name=fact.location.name,
            path=tuple(p.name for p in fact.path),
            item_count=fact.nested_count,
            gone_count=fact.gone_count,
            sub_count=subs[location_id],
            inside=frozenset(p.id for p in fact.path),
        )

    return [
        Group("location", g.id, (), (g.reason,), tuple(place(i) for i in g.members))
        for g in messy_locations(index, flagged, held)
    ]


def _member(index: SearchIndex, item) -> Member:
    chain = index.location_path(index.location_of(item))
    room = chain[0] if chain else None
    return Member(
        item_id=item.id,
        name=item.name,
        image_id=item.image_id,
        asset_id=item.asset_id,
        path=tuple(place.name for place in index.path(item)),
        room_id=room.id if room else None,
        room_name=room.name if room else None,
        inside=frozenset(place.id for place in chain),
        gone=item.gone,
    )


def _row(index: SearchIndex, item, finding: Finding) -> ProblemRow:
    chain = index.location_path(index.location_of(item))
    room = chain[0] if chain else None
    reason = finding.reason
    return ProblemRow(
        kind=finding.kind,
        item_id=item.id,
        name=item.name,
        image_id=item.image_id,
        asset_id=item.asset_id,
        path=tuple(place.name for place in index.path(item)),
        room_id=room.id if room else None,
        room_name=room.name if room else None,
        reason=reason.text if reason else None,
        reason_kind=reason.kind if reason else None,
        shared_with=reason.shared_with if reason else 0,
        inside=frozenset(place.id for place in chain),
    )


def _scoped[T: (ProblemRow, Group, TagGroup)](rows: list[T], scope: str | None) -> list[T]:
    return rows if scope is None else [row for row in rows if scope in row.inside]


def _room_counts(rows: list[ProblemRow]) -> list[RoomCount]:
    named: Counter[tuple[str, str]] = Counter()
    unplaced = 0
    for row in rows:
        if row.room_id and row.room_name is not None:
            named[(row.room_id, row.room_name)] += 1
        else:
            unplaced += 1
    result = [
        RoomCount(id, name, count)
        for (id, name), count in sorted(named.items(), key=lambda kv: (kv[0][1].casefold(), kv[0][0]))
    ]
    if unplaced:
        result.append(RoomCount(NO_ROOM, NO_ROOM_NAME, unplaced))
    return result
