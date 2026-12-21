"""The item state service as the chat tools need it (``homebox_companion.mcp.item_states.ItemStates``).

The library's ``ToolExecutor`` gets this from ``server.dependencies``; the tools then make the
same changes as the item page: Lend through the Borrower list, the rest through
``change_item_state``. A refusal (409 / 422 / 404) becomes ``ItemStateRefused`` with its reason.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from datetime import date
from typing import TYPE_CHECKING, Any

from fastapi import HTTPException

from homebox_companion.mcp.item_states import GoneDetails, ItemStateRefused, StateChanged
from server.services.item_state import (
    Gone,
    Lend,
    NotGone,
    Returned,
    StateChange,
    change_item_state,
    lend_with_borrowers,
    read_item_state,
)

if TYPE_CHECKING:
    from homebox_companion import HomeboxClient
    from server.schemas.item_state import StateChangeResponse
    from server.services.borrowers import Borrowers


class ItemStateTools:
    """``ItemStates`` on top of the item state service. ``borrowers`` returns the Borrower list
    (read at each Lend, so the process-wide list and test overrides are both honoured)."""

    def __init__(self, borrowers: Callable[[], Borrowers]) -> None:
        self._borrowers = borrowers

    def read(self, item: dict[str, Any], today: date) -> dict[str, Any]:
        return read_item_state(item, today).model_dump(exclude_none=True)

    async def lend(
        self, client: HomeboxClient, token: str, item_id: str, borrower: str, due_back: date | None, today: date
    ) -> StateChanged:
        change = Lend(borrower, due_back=due_back)
        return await _answer(lend_with_borrowers(client, token, item_id, change, self._borrowers(), today=today))

    async def returned(self, client: HomeboxClient, token: str, item_id: str, today: date) -> StateChanged:
        return await _change(client, token, item_id, Returned(), today)

    async def gone(
        self, client: HomeboxClient, token: str, item_id: str, details: GoneDetails, today: date
    ) -> StateChanged:
        change = Gone(
            reason=details.reason,
            gone_date=details.gone_date,
            buyer=details.buyer,
            price=details.price,
            recipient=details.recipient,
            note=details.note,
        )
        return await _change(client, token, item_id, change, today)

    async def not_gone(self, client: HomeboxClient, token: str, item_id: str, today: date) -> StateChanged:
        return await _change(client, token, item_id, NotGone(), today)


async def _change(client: HomeboxClient, token: str, item_id: str, change: StateChange, today: date) -> StateChanged:
    return await _answer(change_item_state(client, token, item_id, change, today=today))


async def _answer(made: Awaitable[StateChangeResponse]) -> StateChanged:
    try:
        result = await made
    except HTTPException as e:
        raise ItemStateRefused(str(e.detail)) from e
    return StateChanged(message=result.message, state=result.state.model_dump(exclude_none=True))
