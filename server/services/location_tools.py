"""The location service as the chat tools need it (``homebox_companion.mcp.locations.Locations``).

A refusal (404 / 409 / 422) from ``server.services.locations`` becomes ``LocationRefused`` with
its reason in words.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from fastapi import HTTPException

from homebox_companion.mcp.locations import LocationRefused
from server.services import locations

if TYPE_CHECKING:
    from datetime import date

    from homebox_companion import HomeboxClient


class LocationTools:
    """``Locations`` on top of the location service."""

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
            await locations.delete_location(client, token, location_id, today=today)
        except HTTPException as e:
            raise LocationRefused(str(e.detail)) from e
