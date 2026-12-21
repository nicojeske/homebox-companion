"""The Tag service as the chat tools need it (``homebox_companion.mcp.tags.Tags``).

A refusal (404 / 409 / 422) from ``server.services.tags`` becomes ``TagRefused`` with its reason.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from fastapi import HTTPException

from homebox_companion.mcp.tags import TagRefused
from server.services import tags

if TYPE_CHECKING:
    from homebox_companion import HomeboxClient


class TagTools:
    """``Tags`` on top of the Tag service."""

    async def update(self, client: HomeboxClient, token: str, tag_id: str, changes: dict[str, Any]) -> dict[str, Any]:
        try:
            return await tags.update_tag(client, token, tag_id, **changes)
        except HTTPException as e:
            raise TagRefused(str(e.detail)) from e

    async def delete(self, client: HomeboxClient, token: str, tag_id: str) -> None:
        try:
            await tags.delete_tag(client, token, tag_id)
        except HTTPException as e:
            raise TagRefused(str(e.detail)) from e
