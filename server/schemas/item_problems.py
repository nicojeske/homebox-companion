"""``GET /api/items/{item_id}/problems`` (spec #42, ticket #106)."""

from __future__ import annotations

from pydantic import BaseModel

from server.services.item_problems import ItemProblem


class ItemProblemsResponse(BaseModel):
    """The item's open hints: ``no_photo``, ``not_tagged``, ``vague_name`` (in that order); empty
    for an item with none and for a Gone item."""

    problems: list[ItemProblem]
