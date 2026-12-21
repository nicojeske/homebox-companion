"""What the chat tools need to read and change an item's state (spec #40), handed in by the app.

The item state service (Lent out, Returned, Gone, Not gone after all) lives in the server, which
depends on this library, not the other way. So the library only says what it needs
(``ItemStates``) and the server gives the ``ToolExecutor`` an implementation
(``server.services.item_state_tools``). While a tool runs, ``current_item_states()`` returns it.
"""

from __future__ import annotations

from contextvars import ContextVar
from dataclasses import dataclass
from datetime import date
from typing import TYPE_CHECKING, Any, Literal, Protocol

if TYPE_CHECKING:
    from ..homebox.client import HomeboxClient

GoneReason = Literal["Sold", "Given away", "Thrown away", "Lost"]
"""Why an item is gone (a plain alias, so tool schemas carry the choices inline)."""


class ItemStateRefused(Exception):
    """A state change that does not apply or got bad input; ``str(e)`` is the reason the user reads."""


@dataclass(frozen=True)
class StateChanged:
    """A state change made: the words for it ("Lent to Jonas") and the item's state after it."""

    message: str
    state: dict[str, Any]


@dataclass(frozen=True)
class GoneDetails:
    """Why and when an item is gone; what a reason doesn't take is ignored."""

    reason: GoneReason
    gone_date: date | None = None
    buyer: str | None = None
    price: float | None = None
    recipient: str | None = None
    note: str | None = None


class ItemStates(Protocol):
    """The item state service as the chat tools use it. Changes raise ``ItemStateRefused``."""

    def read(self, item: dict[str, Any], today: date) -> dict[str, Any]:
        """The state of a full item (as ``GET /entities/{id}`` returned it), without empty keys."""
        ...

    async def lend(
        self, client: HomeboxClient, token: str, item_id: str, borrower: str, due_back: date | None, today: date
    ) -> StateChanged: ...

    async def returned(self, client: HomeboxClient, token: str, item_id: str, today: date) -> StateChanged: ...

    async def gone(
        self, client: HomeboxClient, token: str, item_id: str, details: GoneDetails, today: date
    ) -> StateChanged: ...

    async def not_gone(self, client: HomeboxClient, token: str, item_id: str, today: date) -> StateChanged: ...


_item_states: ContextVar[ItemStates | None] = ContextVar("item_states", default=None)


def current_item_states() -> ItemStates | None:
    """The item state service while a tool runs (set by ``ToolExecutor``); ``None`` when the
    executor was built without one (state is then left out and state changes fail)."""
    return _item_states.get()
