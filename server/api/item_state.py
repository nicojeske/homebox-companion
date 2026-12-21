"""Item state changes (spec #40, State changes), all made by ``server/services/item_state.py``.

- ``POST /items/{id}/state/lend``: lend the item (or replace its loan); the borrower goes through
  the Borrower list (``server/services/borrowers.py``): known spelling in, name remembered after.
- ``POST /items/{id}/state/returned``: the loan is over.
- ``POST /items/{id}/state/gone``: the item left the household (sold, given away, thrown away, lost).
- ``POST /items/{id}/state/not-gone``: Not gone after all.
- ``POST /items/{id}/state/move``: move to a location; ends a loan, brings a gone item back.
- ``POST /items/{id}/state/undo``: write back the ``undo`` snapshot any of these answered with.

Each answers ``StateChangeResponse``: the toast's words, the snapshot for its Undo and the new
state. "Today" is the device's date (``X-Local-Date``, see ``get_local_date``).
"""

from __future__ import annotations

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends

from homebox_companion import HomeboxClient
from server.schemas.item_state import GoneRequest, LendRequest, MoveRequest, StateChangeResponse, StateUndo
from server.services.borrowers import Borrowers
from server.services.item_state import (
    Gone,
    Lend,
    Move,
    NotGone,
    Returned,
    StateChange,
    Undo,
    change_item_state,
    lend_with_borrowers,
)

from ..dependencies import get_borrowers, get_client, get_local_date, get_token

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
async def move_item(item_id: str, request: MoveRequest, ctx: Context) -> StateChangeResponse:
    """Move: sets the location; a lent item's loan ends, a gone item comes back (409 when already there)."""
    return await ctx.change(item_id, Move(request.location_id))


@router.post("/items/{item_id}/state/undo")
async def undo_item_state(item_id: str, snapshot: StateUndo, ctx: Context) -> StateChangeResponse:
    """Undo a state change: writes its snapshot back (409 when the item has changed since)."""
    return await ctx.change(item_id, Undo(snapshot))
