"""Item state changes (spec #40, State changes), all made by ``server/services/item_state.py``.

- ``POST /items/{id}/state/lend``: lend the item (or replace its loan); the borrower goes through
  the Borrower list (``server/services/borrowers.py``): known spelling in, name remembered after.
- ``POST /items/{id}/state/returned``: the loan is over.
- ``POST /items/{id}/state/gone``: the item left the household (sold, given away, thrown away, lost).
- ``POST /items/{id}/state/not-gone``: Not gone after all.
- ``POST /items/{id}/state/move``: move to a location; ends a loan, brings a gone item back.
- ``POST /items/{id}/state/from-draft``: Quick-add's Update this item: a draft's values, Asset ID and
  location on an existing item, nothing overwritten (spec #42).
- ``POST /items/{id}/state/add-quantity``: One more of these, the location and loan kept (spec #192).
- ``POST /items/{id}/state/add-tag`` / ``remove-tag``: one Tag on or off, the others stay (bulk, spec #44).
- ``POST /items/{id}/state/relocate``: a new location, the loan or gone state kept (Cleanup's location merge).
- ``POST /items/{id}/state/merge-tags``: merged Tags off, the survivor on (Cleanup's Tag merge, spec #45).
- ``POST /items/{id}/state/undo``: write back the ``undo`` snapshot any of these answered with.

Each answers ``StateChangeResponse``: the toast's words, the snapshot for its Undo and the new
state. "Today" is the device's date (``X-Local-Date``, see ``get_local_date``).
"""

from __future__ import annotations

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException

from homebox_companion import HomeboxClient
from homebox_companion.search import SearchIndex
from server.schemas.item_state import (
    AddQuantityRequest,
    FromDraftRequest,
    GoneRequest,
    LendRequest,
    MergeTagsRequest,
    MoveRequest,
    MoveResponse,
    StateChangeResponse,
    StateUndo,
    TagRequest,
)
from server.services.asset_id_reader import AssetIdReader
from server.services.asset_id_refusal import check_asset_id
from server.services.borrowers import Borrowers
from server.services.item_state import (
    AddQuantity,
    AddTag,
    FromDraft,
    Gone,
    Lend,
    MergeTags,
    Move,
    NotGone,
    Relocate,
    RemoveTag,
    Returned,
    StateChange,
    Undo,
    change_item_state,
    lend_with_borrowers,
    move_with_contents,
)
from server.services.product_barcodes import normalized_or_422

from ..dependencies import get_asset_id_reader, get_borrowers, get_client, get_local_date, get_search_index, get_token

router = APIRouter()


class _Context:
    """What every state endpoint needs besides its change."""

    def __init__(
        self,
        token: Annotated[str, Depends(get_token)],
        client: Annotated[HomeboxClient, Depends(get_client)],
        today: Annotated[date, Depends(get_local_date)],
        borrowers: Annotated[Borrowers, Depends(get_borrowers)],
    ) -> None:
        self.token, self.client, self.today, self.borrowers = token, client, today, borrowers

    async def lend(self, item_id: str, request: LendRequest) -> StateChangeResponse:
        """Lend through the Borrower list: the known spelling is written, the name is remembered."""
        change = Lend(request.borrower, request.lent_since, request.due_back)
        return await lend_with_borrowers(self.client, self.token, item_id, change, self.borrowers, today=self.today)

    async def change(self, item_id: str, change: StateChange) -> StateChangeResponse:
        return await change_item_state(self.client, self.token, item_id, change, today=self.today)


Context = Annotated[_Context, Depends()]


@router.post("/items/{item_id}/state/lend")
async def lend_item(item_id: str, request: LendRequest, ctx: Context) -> StateChangeResponse:
    """Lend the item: sets Lent to, Lent since and Due back."""
    return await ctx.lend(item_id, request)


@router.post("/items/{item_id}/state/returned")
async def return_item(item_id: str, ctx: Context) -> StateChangeResponse:
    """The loan is over: clears the three lent fields (409 when the item is not lent out)."""
    return await ctx.change(item_id, Returned())


@router.post("/items/{item_id}/state/gone")
async def mark_gone(item_id: str, request: GoneRequest, ctx: Context) -> StateChangeResponse:
    """Gone: ends any loan, archives the item, records the reason and date (409 when already gone)."""
    change = Gone(request.reason, request.gone_date, request.buyer, request.price, request.recipient, request.note)
    return await ctx.change(item_id, change)


@router.post("/items/{item_id}/state/not-gone")
async def not_gone(item_id: str, ctx: Context) -> StateChangeResponse:
    """Not gone after all: un-archives, clears the gone and sold fields (409 when not gone)."""
    return await ctx.change(item_id, NotGone())


@router.post("/items/{item_id}/state/move")
async def move_item(
    item_id: str,
    request: MoveRequest,
    ctx: Context,
    index: Annotated[SearchIndex, Depends(get_search_index)],
) -> MoveResponse:
    """Move: sets the location; a lent item's loan ends, a gone item comes back (409 when already there).
    ``inside`` counts what went along in a container item."""
    index.ensure_fresh(ctx.client, ctx.token)
    return await move_with_contents(ctx.client, ctx.token, item_id, Move(request.location_id), index, today=ctx.today)


@router.post("/items/{item_id}/state/relocate")
async def relocate_item(item_id: str, request: MoveRequest, ctx: Context) -> StateChangeResponse:
    """Merge locations: sets the location and keeps the loan or gone state (409 when already there)."""
    return await ctx.change(item_id, Relocate(request.location_id))


@router.post("/items/{item_id}/state/add-quantity")
async def add_quantity(item_id: str, request: AddQuantityRequest, ctx: Context) -> StateChangeResponse:
    """One more of these: adds to the current quantity (409 when the item is gone)."""
    return await ctx.change(item_id, AddQuantity(request.count))


@router.post("/items/{item_id}/state/add-tag")
async def add_tag(item_id: str, request: TagRequest, ctx: Context) -> StateChangeResponse:
    """Add one Tag, keeping the others (409 when the item carries it already)."""
    return await ctx.change(item_id, AddTag(request.tag_id))


@router.post("/items/{item_id}/state/merge-tags")
async def merge_tags(item_id: str, request: MergeTagsRequest, ctx: Context) -> StateChangeResponse:
    """Tag merge: the merged Tags off, the survivor on once, the rest stay (409 when it carries none)."""
    return await ctx.change(item_id, MergeTags(request.survivor_id, tuple(request.merged_ids)))


@router.post("/items/{item_id}/state/remove-tag")
async def remove_tag(item_id: str, request: TagRequest, ctx: Context) -> StateChangeResponse:
    """Remove one Tag, keeping the others (409 when the item does not carry it)."""
    return await ctx.change(item_id, RemoveTag(request.tag_id))


@router.post("/items/{item_id}/state/from-draft")
async def update_from_draft(
    item_id: str,
    request: FromDraftRequest,
    ctx: Context,
    asset_ids: Annotated[AssetIdReader, Depends(get_asset_id_reader)],
) -> StateChangeResponse:
    """Update this item: fill empty fields, put on the Asset ID, move (409 when there is nothing to write).

    A held or automatic-zone Asset ID is refused (422) like on every Asset ID write, but one the
    item is Tagged with already is simply left out.
    """
    if request.asset_id and (
        refusal := await check_asset_id(asset_ids, ctx.token, request.asset_id, exclude_id=item_id)
    ):
        raise HTTPException(status_code=422, detail=refusal.message)
    values = request.values.model_dump(by_alias=True, exclude_none=True)
    barcode = normalized_or_422(request.barcode) if request.barcode else None
    change = FromDraft(values=values, asset_id=request.asset_id, barcode=barcode, location_id=request.location_id)
    return await ctx.change(item_id, change)


@router.post("/items/{item_id}/state/undo")
async def undo_item_state(item_id: str, snapshot: StateUndo, ctx: Context, force: bool = False) -> StateChangeResponse:
    """Undo a state change: writes its snapshot back (409 when the item has changed since).

    ``force=true`` skips that check: the Move task's and bulk actions' Undo.
    """
    return await ctx.change(item_id, Undo(snapshot, force=force))
