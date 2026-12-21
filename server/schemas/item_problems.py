"""``GET /api/items/{item_id}/problems`` (spec #42, ticket #106; Catch-all from spec #43)."""

from __future__ import annotations

from pydantic import BaseModel

from server.services.item_problems import ItemProblem


class CatchAllPlace(BaseModel):
    """The Catch-all location an item is in or below."""

    id: str
    name: str


class VagueReasonModel(BaseModel):
    """Why the name is vague: ``kind`` is ``placeholder``, ``generic_word``, ``shared`` or ``one_word``."""

    kind: str
    text: str
    sharedWith: int = 0


class ItemProblemsResponse(BaseModel):
    """The item's open hints: ``no_photo``, ``not_tagged``, ``vague_name``, ``catch_all`` (in that
    order); empty for an item with none and for a Gone item. A dismissed problem is not among
    them but in ``dismissed``. ``catchAll`` names the flagged location when ``catch_all`` is among
    them; ``vagueReason`` the reason when ``vague_name`` is."""

    problems: list[ItemProblem]
    catchAll: CatchAllPlace | None = None
    dismissed: list[ItemProblem] = []
    vagueReason: VagueReasonModel | None = None
    duplicateGroup: list[str] = []
    """The item ids of the Likely duplicate group it is in (itself included), else empty."""
