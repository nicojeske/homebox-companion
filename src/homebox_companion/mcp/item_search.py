"""What the chat tools need to search and list items: the companion's search index (spec #41).

``search_items`` and ``list_items`` read the group's ``SearchIndex`` (the same one the Search screen
uses) through ``homebox_companion.search.search``; they never ask Homebox's own ``q`` search. The
index lives in the server, so the app hands the ``ToolExecutor`` a provider (``SearchIndexProvider``)
and, while a tool runs, ``current_search_index()`` returns it, as ``item_states`` does for state.
"""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable, Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from typing import TYPE_CHECKING, Any

from pydantic import Field

from ..core.config import settings
from ..homebox.views import CompactItemView, ItemView
from ..search import SearchHit, SearchIndex, SearchQuery
from ..search.matching import fold
from ..search.query import ListOrder, StateFilter, TagMode
from .item_states import current_item_states
from .types import ToolParams, current_today

if TYPE_CHECKING:
    from ..homebox.client import HomeboxClient

SearchIndexProvider = Callable[["HomeboxClient", str], Awaitable[SearchIndex]]
"""Gives the index of the group the token acts on."""

_search_index_provider: ContextVar[SearchIndexProvider | None] = ContextVar("search_index_provider", default=None)

FIRST_BUILD_WAIT = 30.0
"""Seconds a tool waits for the very first index build (an index loaded from a snapshot answers at once)."""


@contextmanager
def use_search_index(provider: SearchIndexProvider | None) -> Iterator[None]:
    """While a tool runs: ``current_search_index`` reads through ``provider``."""
    token = _search_index_provider.set(provider)
    try:
        yield
    finally:
        _search_index_provider.reset(token)


class SearchFilterParams(ToolParams):
    """The filter parameters ``search_items`` and ``list_items`` share (besides their Tags and
    location, which the two tools name differently)."""

    tag_mode: TagMode = Field(
        default="all",
        description="With several tags: 'all' = items carrying every tag, 'any' = at least one.",
    )
    state: StateFilter = Field(
        default="any",
        description="'any' (default; gone items included, after the rest), 'lent' (lent out) or 'gone' (archived).",
    )


class SearchRefused(Exception):
    """A filter that names nothing (or several things); ``str(e)`` is what the assistant reads."""


async def current_search_index(client: HomeboxClient, token: str) -> SearchIndex:
    """The group's index, started if stale; on its very first build, waits for it (bounded)."""
    provider = _search_index_provider.get()
    if provider is None:
        raise SearchRefused("Search is not available.")
    index = await provider(client, token)
    index.ensure_fresh(client, token)
    if not index.complete and index.refreshing:
        try:
            await asyncio.wait_for(asyncio.shield(index.refresh(client, token)), FIRST_BUILD_WAIT)
        except TimeoutError:
            pass  # answer from what the index holds so far; the result says it is still building
    return index


def resolve_location(index: SearchIndex, name_or_id: str) -> str:
    """A location's id from its id or its name (case-insensitive)."""
    wanted = name_or_id.strip()
    if wanted in index.locations:
        return wanted
    matches = [loc.id for loc in index.locations.values() if fold(loc.name) == fold(wanted)]
    if not matches:
        raise SearchRefused(f"Location '{name_or_id}' not found")
    if len(matches) > 1:
        raise SearchRefused(
            f"Ambiguous location name '{name_or_id}' matches {len(matches)} locations. Use the id instead: {matches}"
        )
    return matches[0]


def resolve_tags(index: SearchIndex, tags: list[str]) -> tuple[str, ...]:
    """Tag ids from ids or names (case-insensitive)."""
    ids: list[str] = []
    for tag in tags:
        wanted = tag.strip()
        if wanted in index.tags:
            ids.append(wanted)
            continue
        matches = [tag_id for tag_id, name in index.tags.items() if fold(name) == fold(wanted)]
        if not matches:
            raise SearchRefused(f"Tag '{tag}' not found")
        ids.append(matches[0])
    return tuple(ids)


def build_query(
    index: SearchIndex,
    filters: SearchFilterParams,
    *,
    tags: list[str] | None,
    location: str | None,
    page: int,
    page_size: int,
    q: str = "",
    order: ListOrder = "default",
) -> SearchQuery:
    """The ``SearchQuery`` of a tool call: Tags and location resolved from names or ids, the page
    (1-indexed) as offset and limit. Raises ``SearchRefused`` for a Tag or location it can't name."""
    return SearchQuery(
        q=q,
        offset=(page - 1) * page_size,
        limit=page_size,
        tags=resolve_tags(index, tags or []),
        tag_mode=filters.tag_mode,
        location=resolve_location(index, location) if location else None,
        state=filters.state,
        today=current_today(),
        order=order,
    )


def item_entry(index: SearchIndex, hit: SearchHit, *, compact: bool) -> dict[str, Any]:
    """An index item as a tool result entry: the compact or full item view plus its path and state."""
    item = hit.item
    path = index.path(item)
    parent = path[-1] if path else None
    raw = {
        **item.as_homebox(),
        "parent": {"id": parent.id, "name": parent.name} if parent else None,
        "tags": [{"id": tag_id, "name": name} for tag_id, name in index.tag_refs(item)],
        "manufacturer": item.manufacturer,
    }
    view = (CompactItemView if compact else ItemView).from_dict(raw).model_dump(by_alias=True)
    view["path"] = " › ".join(location.name for location in path)
    view["url"] = f"{settings.effective_link_base_url}/item/{item.id}"
    if hit.match_label and hit.match_field not in (None, "name", "location"):
        view["matchedIn"] = hit.match_label
    states = current_item_states()
    state = states.read(raw, current_today()) if states else {}
    if state:
        view["state"] = state
    return view
