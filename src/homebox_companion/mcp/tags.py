"""What the chat tools need to change and delete a Tag, handed in by the app.

The Tag service lives in the server, which depends on this library, not the other way. So the
library only says what it needs (``Tags``) and the server gives the ``ToolExecutor`` an
implementation (``server.services.tag_tools``). While a tool runs, ``current_tags()`` returns it.
"""

from __future__ import annotations

from contextvars import ContextVar
from typing import TYPE_CHECKING, Any, Protocol

if TYPE_CHECKING:
    from ..homebox.client import HomeboxClient


class TagRefused(Exception):
    """A Tag write that does not apply; ``str(e)`` is the reason the user reads."""


class Tags(Protocol):
    """The Tag service as the chat tools use it. Writes raise ``TagRefused``."""

    async def update(self, client: HomeboxClient, token: str, tag_id: str, changes: dict[str, Any]) -> dict[str, Any]:
        """``changes`` keys: ``name``, ``description``, ``color``; the rest of the Tag is kept.
        A name another Tag already has is refused."""
        ...

    async def delete(self, client: HomeboxClient, token: str, tag_id: str) -> None: ...


_tags: ContextVar[Tags | None] = ContextVar("tags", default=None)


def current_tags() -> Tags | None:
    """The Tag service while a tool runs (set by ``ToolExecutor``); ``None`` when the executor was
    built without one (the Tag write tools then fail)."""
    return _tags.get()
