"""Likely duplicate candidates for a Quick-add draft (spec #42, Likely duplicate check; ticket #107).

Quick-add calls ``POST /items/likely-duplicates`` on Save, before anything is written. The
matching rules live in ``homebox_companion.search.duplicates``; the candidates come from the
requesting group's search index, answered from what it holds (like Search, a stale index starts
a refresh in the background).
"""

from __future__ import annotations

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends

from homebox_companion import HomeboxClient
from homebox_companion.core import config
from homebox_companion.search import SearchIndex
from homebox_companion.search.duplicates import (
    IN_LIST_NAME_THRESHOLD,
    Candidate,
    Draft,
    in_list_matches,
    likely_duplicates,
)
from server.services.item_state import read_item_state
from server.services.product_barcodes import normalize_product_barcode

from ..dependencies import get_client, get_local_date, get_search_index, get_token
from ..schemas.duplicates import (
    BatchDuplicatesRequest,
    BatchDuplicatesResponse,
    CardDuplicates,
    CardMatch,
    DuplicateCandidate,
    LikelyDuplicatesRequest,
    LikelyDuplicatesResponse,
)
from ..schemas.items import ItemPathSegment

router = APIRouter()


def _candidate(index: SearchIndex, candidate: Candidate, today: date) -> DuplicateCandidate:
    item = candidate.item
    return DuplicateCandidate(
        id=item.id,
        name=item.name,
        assetId=item.asset_id or None,
        thumbnailId=item.image_id,
        path=[ItemPathSegment(id=location.id, name=location.name) for location in index.path(item)],
        state=read_item_state(item.as_homebox(), today),
        reasons=list(candidate.reasons),
    )


def _draft(card: LikelyDuplicatesRequest) -> Draft:
    barcode = normalize_product_barcode(card.barcode) or card.barcode.strip()
    return Draft(name=card.name, serial=card.serial, barcode=barcode)


@router.post("/items/likely-duplicates")
async def find_likely_duplicates(
    request: LikelyDuplicatesRequest,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    index: Annotated[SearchIndex, Depends(get_search_index)],
    today: Annotated[date, Depends(get_local_date)],
) -> LikelyDuplicatesResponse:
    """Up to 3 items the draft may already be (gone ones too): Same barcode (the ``Barcode`` field
    exactly), Same serial (without case, spaces or dashes), Similar name (at least
    ``HBC_DUPLICATE_NAME_THRESHOLD`` alike). An item matching for several reasons comes once."""
    index.ensure_fresh(client, token)
    found = likely_duplicates(index, _draft(request), threshold=config.settings.duplicate_name_threshold)
    return LikelyDuplicatesResponse(candidates=[_candidate(index, candidate, today) for candidate in found])


@router.post("/items/likely-duplicates/batch")
async def find_likely_duplicates_batch(
    request: BatchDuplicatesRequest,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    index: Annotated[SearchIndex, Depends(get_search_index)],
    today: Annotated[date, Depends(get_local_date)],
) -> BatchDuplicatesResponse:
    """Onboarding's batch form: per card the same candidates as ``/items/likely-duplicates`` (same
    rules, gone items too) and the earlier cards of the list it matches by the same rules (barcode,
    serial, name at least ``IN_LIST_NAME_THRESHOLD``, stricter than Quick-add's). A pair is reported on
    the later card only."""
    index.ensure_fresh(client, token)
    threshold = config.settings.duplicate_name_threshold
    drafts = [(card.id, _draft(card)) for card in request.cards]
    matches = in_list_matches(drafts, threshold=IN_LIST_NAME_THRESHOLD)
    return BatchDuplicatesResponse(
        cards=[
            CardDuplicates(
                id=card_id,
                candidates=[
                    _candidate(index, candidate, today)
                    for candidate in likely_duplicates(index, draft, threshold=threshold)
                ],
                matches=[CardMatch(cardId=other, reasons=list(reasons)) for other, reasons in matches.get(card_id, [])],
            )
            for card_id, draft in drafts
        ]
    )
