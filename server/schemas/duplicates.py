"""``POST /api/items/likely-duplicates`` (spec #42, Likely duplicate check; ticket #107)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from server.schemas.item_state import ItemState
from server.schemas.items import ItemPathSegment

type DuplicateReason = Literal["barcode", "serial", "name"]
"""Why an item is a candidate; the sheet says "Same barcode", "Same serial", "Similar name"."""


class LikelyDuplicatesRequest(BaseModel):
    """The draft as the check reads it; leave out (or send ``""``) what isn't filled."""

    model_config = ConfigDict(extra="forbid")

    name: str = ""
    serial: str = ""
    barcode: str = ""
    """The product barcode; normalised (GTIN-13 or EAN-8) when it is one, else compared as typed."""


class DuplicateCandidate(BaseModel):
    """An existing item the draft may be: a row of the duplicate sheet. ``path``: Rooms first,
    the item's own location last; ``thumbnailId``: the primary photo's attachment id; ``state``
    for the mini stamp (Gone, Lent / Overdue); ``reasons`` in the order barcode, serial, name."""

    id: str
    name: str
    assetId: str | None = None
    quantity: int
    thumbnailId: str | None = None
    path: list[ItemPathSegment] = Field(default_factory=list)
    state: ItemState
    reasons: list[DuplicateReason]


class LikelyDuplicatesResponse(BaseModel):
    """Up to 3 candidates, best first; empty when nothing looks like the draft."""

    candidates: list[DuplicateCandidate]


class DuplicateCard(LikelyDuplicatesRequest):
    """One included card of the onboarding list; ``id`` is the frontend's, echoed back."""

    id: str


class BatchDuplicatesRequest(BaseModel):
    """Every included card, in list order (the order decides which card of a pair is the later)."""

    model_config = ConfigDict(extra="forbid")

    cards: list[DuplicateCard]


class CardMatch(BaseModel):
    """An earlier card in the list this card looks like; ``reasons`` as for a candidate."""

    cardId: str
    reasons: list[DuplicateReason]


class CardDuplicates(BaseModel):
    """One card's answer: up to 3 existing candidates (best first) and the earlier cards it matches.
    A pair of cards is reported on the later card only."""

    id: str
    candidates: list[DuplicateCandidate]
    matches: list[CardMatch]


class BatchDuplicatesResponse(BaseModel):
    """One entry per request card, in request order."""

    cards: list[CardDuplicates]
