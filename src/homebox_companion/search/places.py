"""What the index knows about each location (spec #43, ticket #122): the facts the Locations
screen shows, in one pass over the items.

Counts are of items, never of quantities (Homebox's own ``itemCount`` sums quantities). An item
counts for its enclosing location through any container items (``SearchIndex.location_of``) and for
every location above it. Gone items are in no count (``gone_count`` apart) and no photo strip.
"""

from __future__ import annotations

from collections.abc import Collection
from dataclasses import dataclass

from .index import SearchIndex
from .loans import is_lent
from .records import IndexedLocation, parse_time

PHOTOS_PER_PLACE = 4


@dataclass(frozen=True, slots=True)
class PhotoRef:
    """A photo by the item it belongs to and its attachment id (a thumbnail needs both)."""

    item_id: str
    image_id: str


@dataclass(frozen=True, slots=True)
class PlaceFacts:
    """One location: its path (Rooms first, itself last), the items in it and below it
    (``nested_count``), of those the lent ones, the items directly in it (``direct_count``, items
    in container items included), the gone items in it or below it (``gone_count``) and up to four
    photos from inside, newest first. ``catch_all``: the location is flagged as a Catch-all location
    (the flag itself, not inherited)."""

    location: IndexedLocation
    path: tuple[IndexedLocation, ...]
    nested_count: int
    lent_count: int
    direct_count: int
    gone_count: int
    photos: tuple[PhotoRef, ...]
    catch_all: bool = False


def place_facts(index: SearchIndex, catch_all: Collection[str] = ()) -> dict[str, PlaceFacts]:
    """The facts of every location, by id. ``catch_all``: the group's flagged location ids."""
    nested = dict.fromkeys(index.locations, 0)
    lent = dict.fromkeys(index.locations, 0)
    direct = dict.fromkeys(index.locations, 0)
    gone = dict.fromkeys(index.locations, 0)
    photos: dict[str, list[PhotoRef]] = {}
    newest_first = sorted(index.items.values(), key=lambda item: parse_time(item.created_at), reverse=True)
    for item in newest_first:
        path = index.location_path(index.location_of(item))
        if item.gone:
            for location in path:
                gone[location.id] += 1
            continue
        if not path:
            continue
        direct[path[-1].id] += 1
        for location in path:
            nested[location.id] += 1
            if is_lent(item):
                lent[location.id] += 1
        if item.image_id:
            for location in path:
                shown = photos.setdefault(location.id, [])
                if len(shown) < PHOTOS_PER_PLACE:
                    shown.append(PhotoRef(item.id, item.image_id))
    return {
        location.id: PlaceFacts(
            location=location,
            path=tuple(index.location_path(location.id)),
            nested_count=nested[location.id],
            lent_count=lent[location.id],
            direct_count=direct[location.id],
            gone_count=gone[location.id],
            photos=tuple(photos.get(location.id, ())),
            catch_all=location.id in catch_all,
        )
        for location in index.locations.values()
    }
