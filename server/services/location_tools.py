"""The location service as the chat tools need it (``homebox_companion.mcp.locations.Locations``).

A refusal (404 / 409 / 422) from ``server.services.locations`` becomes ``LocationRefused`` with
its reason in words.
"""

from __future__ import annotations

import asyncio
from typing import TYPE_CHECKING, Any

from fastapi import HTTPException

from homebox_companion.mcp.locations import LocationRefused
from server.services import locations

if TYPE_CHECKING:
    from collections.abc import Callable
    from datetime import date

    from homebox_companion import HomeboxClient
    from server.services.catch_all import CatchAllLocations


class LocationTools:
    """``Locations`` on top of the location service. ``catch_all``: gives the Catch-all flag store."""

    def __init__(self, catch_all: Callable[[], CatchAllLocations] | None = None) -> None:
        self._catch_all = catch_all

    async def catch_all_ids(self, client: HomeboxClient, token: str) -> frozenset[str]:
        if self._catch_all is None:
            return frozenset()
        group, existing = await asyncio.gather(client.current_group_id(token), client.list_locations(token))
        return await self._catch_all().flagged(group, {loc["id"] for loc in existing})

    async def create(
        self, client: HomeboxClient, token: str, *, name: str, description: str, parent_id: str | None
    ) -> dict[str, Any]:
        try:
            return await locations.create_location(
                client, token, name=name, description=description, parent_id=parent_id
            )
        except HTTPException as e:
            raise LocationRefused(str(e.detail)) from e

    async def update(
        self, client: HomeboxClient, token: str, location_id: str, changes: dict[str, Any]
    ) -> dict[str, Any]:
        try:
            return await locations.update_location(client, token, location_id, changes)
        except HTTPException as e:
            raise LocationRefused(str(e.detail)) from e

    async def delete(self, client: HomeboxClient, token: str, location_id: str, today: date) -> None:
        try:
            await locations.delete_location(
                client, token, location_id, today=today, catch_all=self._catch_all() if self._catch_all else None
            )
        except HTTPException as e:
            raise LocationRefused(str(e.detail)) from e
