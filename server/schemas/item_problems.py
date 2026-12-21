"""``GET /api/items/{item_id}/problems`` (spec #42, ticket #106; Catch-all from spec #43)."""

from __future__ import annotations

from pydantic import BaseModel

from server.services.item_problems import ItemProblem


class CatchAllPlace(BaseModel):
    """The Catch-all location an item is in or below."""

    id: str
    name: str


class ItemProblemsResponse(BaseModel):
    """The item's open hints: ``no_photo``, ``not_tagged``, ``vague_name``, ``catch_all`` (in that
    order); empty for an item with none and for a Gone item. ``catchAll`` names the flagged
    location when ``catch_all`` is among them."""

    problems: list[ItemProblem]
    catchAll: CatchAllPlace | None = None
