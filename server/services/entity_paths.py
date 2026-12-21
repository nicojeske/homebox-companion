"""Where an entity sits: its location path, for the lists that show one (spec #39)."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from loguru import logger

from server.schemas.items import ItemPathSegment

if TYPE_CHECKING:
    from homebox_companion import HomeboxClient


def ancestors(raw_path: list[dict[str, Any]], entity_id: str) -> list[ItemPathSegment]:
    """Homebox's path for an entity (which ends with the entity itself), without the entity."""
    return [ItemPathSegment(id=seg["id"], name=seg.get("name", "")) for seg in raw_path if seg.get("id") != entity_id]


async def fetch_ancestors(client: HomeboxClient, token: str, entity_id: str) -> list[ItemPathSegment]:
    """The entity's location path; empty (with a warning) when Homebox can't give it."""
    try:
        raw_path = await client.get_item_path(token, entity_id)
    except Exception as e:  # noqa: BLE001 - a missing path never fails the list it decorates
        logger.warning(f"Failed to fetch path for {entity_id}, path will be empty: {e}")
        return []
    return ancestors(raw_path, entity_id)
