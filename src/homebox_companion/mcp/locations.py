"""What the chat tools need to create, change and delete a location (spec #43), handed in by the app.

The location service lives in the server, which depends on this library, not the other way. So
the library only says what it needs (``Locations``) and the server gives the ``ToolExecutor`` an
implementation (``server.services.location_tools``). While a tool runs, ``current_locations()``
returns it.
"""

from __future__ import annotations

from contextvars import ContextVar
from datetime import date
from typing import TYPE_CHECKING, Any, Protocol

if TYPE_CHECKING:
    from ..homebox.client import HomeboxClient


class LocationRefused(Exception):
    """A location write that does not apply; ``str(e)`` is the reason the user reads."""


class Locations(Protocol):
    """The location service as the chat tools use it. Writes raise ``LocationRefused``."""

    async def create(
        self, client: HomeboxClient, token: str, *, name: str, description: str, parent_id: str | None
    ) -> dict[str, Any]: ...

    async def update(
        self, client: HomeboxClient, token: str, location_id: str, changes: dict[str, Any]
    ) -> dict[str, Any]:
        """``changes`` keys: ``name``, ``description``, ``parentId`` (``None`` = top level)."""
        ...

    async def delete(self, client: HomeboxClient, token: str, location_id: str, today: date) -> None: ...

    async def catch_all_ids(self, client: HomeboxClient, token: str) -> frozenset[str]:
        """The group's locations flagged as Catch-all locations (a flag of a deleted location is dropped
        on the way). Read only: chat has no tool to set it."""
        ...


_locations: ContextVar[Locations | None] = ContextVar("locations", default=None)


def current_locations() -> Locations | None:
    """The location service while a tool runs (set by ``ToolExecutor``); ``None`` when the
    executor was built without one (the location write tools then fail)."""
    return _locations.get()
