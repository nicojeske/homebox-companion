"""The location service (spec #43, Locations): the one place that writes locations.

Homebox's location update is a full replace and its delete orphans what is inside, so every
location write goes through here: create (the parent must be a location), update as a
GET-merge-PUT (``entity_update_payload``: the Asset ID, notes and custom fields a plain
rename would clear are written back), a move guard and a delete guard. A refusal is an
``HTTPException`` (404 missing, 422 not a location or bad input, 409 refused), which the
route returns and the chat tools turn into the reason they tell the user.

The guards read Homebox itself (the location tree, the entity lists), never the Search index,
which may lag a change made in Homebox's own UI. Every write goes through the Homebox client,
whose write listener updates the Search index before the call returns.
"""

from __future__ import annotations

import asyncio
from datetime import date
from typing import TYPE_CHECKING, Any

from fastapi import HTTPException

from homebox_companion.core.messages import short_name
from server.services.entity_writes import get_entity_or_404, is_location, put_entity
from server.services.item_state import MoveGone, change_item_state

if TYPE_CHECKING:
    from homebox_companion import HomeboxClient
    from server.services.catch_all import CatchAllLocations

_NOT_FOUND = "Location not found"
_PARALLEL_MOVES = 4
"""Parallel state writes are safe at four, paced by the client's write limiter (docs/homebox-api.md)."""


def _clean_name(name: str) -> str:
    cleaned = name.strip()
    if not cleaned:
        raise HTTPException(status_code=422, detail="A location needs a name")
    return cleaned


async def _get_location(client: HomeboxClient, token: str, location_id: str, what: str = "Location") -> dict[str, Any]:
    """A location as Homebox has it: 404 when missing, 422 when it is an item."""
    location = await get_entity_or_404(client, token, location_id, what)
    if not is_location(location):
        if what == "Location":
            raise HTTPException(status_code=404, detail=_NOT_FOUND)
        raise HTTPException(status_code=422, detail=f"{what} must be a location")
    return location


def _subtree_ids(tree: list[dict[str, Any]], location_id: str) -> set[str]:
    """``location_id`` and every location under it, from the ``GET /entities/tree`` nodes."""

    def collect(node: dict[str, Any]) -> set[str]:
        return {node["id"]}.union(*(collect(child) for child in node.get("children") or []))

    def find(nodes: list[dict[str, Any]]) -> dict[str, Any] | None:
        for node in nodes:
            if node["id"] == location_id:
                return node
            if found := find(node.get("children") or []):
                return found
        return None

    node = find(tree)
    return collect(node) if node else {location_id}


async def _refuse_move_into_itself(client: HomeboxClient, token: str, location_id: str, parent_id: str) -> None:
    """409 when ``parent_id`` is the location itself or anything under it (Homebox has no check)."""
    if parent_id in _subtree_ids(await client.get_location_tree(token), location_id):
        raise HTTPException(status_code=409, detail="A location cannot be moved into itself or a place inside it")


async def create_location(
    client: HomeboxClient, token: str, *, name: str, description: str = "", parent_id: str | None = None
) -> dict[str, Any]:
    """Create a location, top level or under ``parent_id`` (which must be a location)."""
    name = _clean_name(name)
    if parent_id:
        await _get_location(client, token, parent_id, "Parent location")
    return await client.create_location(token, name, description, parent_id)


async def update_location(
    client: HomeboxClient, token: str, location_id: str, changes: dict[str, Any]
) -> dict[str, Any]:
    """Change only the keys in ``changes`` (``name``, ``description``, ``parentId``; ``parentId``
    ``None`` = top level) and write everything else back as it is."""
    if not changes:
        raise HTTPException(status_code=422, detail="Nothing to change")
    if "name" in changes:
        changes = {**changes, "name": _clean_name(changes["name"])}
    location = await _get_location(client, token, location_id)
    if changes.get("parentId"):
        await _get_location(client, token, changes["parentId"], "Parent location")
        await _refuse_move_into_itself(client, token, location_id, changes["parentId"])
    return await put_entity(client, token, location, **changes)


def _plural(count: int, noun: str) -> str:
    return f"{count} {noun}" if count == 1 else f"{count} {noun}s"


async def _contents(client: HomeboxClient, token: str, location_id: str) -> tuple[list[dict[str, Any]], int]:
    """What sits directly in a location, from Homebox: its items (archived included) and how
    many sub-locations it has."""
    items = await client.list_items(token, location_id=location_id, include_archived=True)
    sub_locations = await client.list_items(token, location_id=location_id, is_location=True, page_size=1)
    return items.get("items") or [], int(sub_locations.get("total") or 0)


def _refuse_not_empty(name: str, items: int, sub_locations: int, *, kind: str = "item") -> None:
    parts = []
    if items:
        parts.append(_plural(items, kind))
    if sub_locations:
        parts.append(_plural(sub_locations, "sub-location"))
    if parts:
        raise HTTPException(status_code=409, detail=f"{short_name(name)} still holds {' and '.join(parts)}")


async def set_catch_all(
    client: HomeboxClient, token: str, catch_all: CatchAllLocations, location_id: str, flag: bool
) -> dict[str, Any]:
    """Flag a location as a Catch-all location, or unflag it (404 for an unknown one); returns the
    location. The flag is kept in the companion, per group, not in Homebox."""
    location = await _get_location(client, token, location_id)
    await catch_all.set_flag(await client.current_group_id(token), location_id, flag)
    return location


async def delete_location(
    client: HomeboxClient,
    token: str,
    location_id: str,
    *,
    move_gone_to: str | None = None,
    today: date,
    catch_all: CatchAllLocations | None = None,
) -> None:
    """Delete a location that is empty (409 naming the counts otherwise: Homebox would move
        whatever is inside to the top level).

        ``move_gone_to``: a location that holds only gone items has them moved there first (each
        stays gone, ``MoveGone``), is checked empty again, then deleted; anything that is not a gone
        item inside refuses it and nothing moves. A deleted location's Catch-all flag (``catch_all``,
    the store) is dropped at once.
    """
    location = await _get_location(client, token, location_id)
    name = location.get("name") or "This location"
    items, sub_locations = await _contents(client, token, location_id)
    if move_gone_to is None:
        _refuse_not_empty(name, len(items), sub_locations)
    else:
        live = [item for item in items if not item.get("archived")]
        _refuse_not_empty(name, len(live), sub_locations, kind="item that is not gone")
        if items:
            await _get_location(client, token, move_gone_to, "Destination")
            if move_gone_to in _subtree_ids(await client.get_location_tree(token), location_id):
                raise HTTPException(
                    status_code=409, detail=f"The gone items cannot move into {short_name(name)} itself"
                )
            gate = asyncio.Semaphore(_PARALLEL_MOVES)

            async def move(item: dict[str, Any]) -> None:
                async with gate:
                    await change_item_state(client, token, item["id"], MoveGone(move_gone_to), today=today)

            await asyncio.gather(*(move(item) for item in items))
            items, sub_locations = await _contents(client, token, location_id)
            _refuse_not_empty(name, len(items), sub_locations)
    await client.delete_location(token, location_id)
    if catch_all is not None:
        await catch_all.drop(await client.current_group_id(token), location_id)
