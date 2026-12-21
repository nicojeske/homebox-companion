"""The one search function every caller goes through: the API, later the chat tools and pickers.

``search(index, query)`` reads a ``SearchIndex`` and answers a ``SearchQuery``. Today: an empty
query lists **Recently added** (newest first); a typed query keeps the items where every word
appears in some field (a plain case-insensitive stand-in for the ranked, typo-tolerant matching of
spec #41, Matching and ranking). Filters, places, Did you mean and Maybe you meant extend
``SearchQuery`` / ``SearchResult`` with fields of their own.
"""

from __future__ import annotations

from dataclasses import dataclass

from .index import SearchIndex
from .records import IndexedItem, parse_time

PAGE_SIZE = 50


@dataclass(frozen=True, slots=True)
class SearchQuery:
    q: str = ""
    offset: int = 0
    limit: int = PAGE_SIZE


@dataclass(frozen=True, slots=True)
class SearchHit:
    item: IndexedItem
    match_field: str | None = None
    """The field the best match came from (for the row's match line); ``None`` without a query."""


@dataclass(frozen=True, slots=True)
class SearchResult:
    hits: list[SearchHit]
    """The page asked for (``offset``, ``limit``)."""
    total: int
    """Every hit, not only this page's."""


def _matches(index: SearchIndex, item: IndexedItem, words: list[str]) -> bool:
    texts = [
        item.name,
        item.description,
        item.notes,
        item.manufacturer,
        item.model,
        item.serial,
        item.asset_id,
        *index.tag_names(item),
        *(location.name for location in index.path(item)),
        *(text for _, text in item.fields),
    ]
    haystack = "\n".join(texts).casefold()
    return all(word in haystack for word in words)


def search(index: SearchIndex, query: SearchQuery) -> SearchResult:
    """Answer ``query`` from ``index`` (whatever it holds so far while a first build runs)."""
    words = query.q.casefold().split()
    items = [item for item in index.items.values() if _matches(index, item, words)]
    items.sort(key=lambda item: parse_time(item.created_at), reverse=True)
    page = items[query.offset : query.offset + query.limit]
    return SearchResult(hits=[SearchHit(item) for item in page], total=len(items))
