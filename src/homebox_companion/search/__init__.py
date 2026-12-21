"""The companion's own search index over every Homebox item (ADR 0001, spec #41).

- ``records``: what the index keeps per item and location.
- ``index``: one group's ``SearchIndex``: refresh from Homebox, write-through, status.
- ``snapshot``: saving and loading an index (format-versioned) in the data directory.
- ``indexes``: ``SearchIndexes``, one index per Homebox group, and the client's write listener.
- ``query``: ``search(index, SearchQuery)``, the one search function (Search, pickers, chat tools).
- ``places``: per-location facts (nested, lent and direct counts, Room photos) for the Locations screen.
- ``loans``: loan and Gone fields of an item, and the Lent out order.
- ``counts``: the Lent out / overdue / Gone counts for the nav and Home.
- ``matching``: typo-tolerant ranked matching, match lines (snippets) and Did you mean.
- ``embedder`` / ``embedding_model``: the local embedder behind "Maybe you meant" (ADR 0003).
- ``vectors``: the item vectors Maybe you meant compares a query with, and each item's embedding text.
"""

from .index import HomeboxReader, IndexStatus, SearchIndex
from .matching import SnippetPart
from .query import SearchHit, SearchQuery, SearchResult, search
from .records import IndexedItem, IndexedLocation, LocationEntry

__all__ = [
    "HomeboxReader",
    "IndexStatus",
    "IndexedItem",
    "IndexedLocation",
    "LocationEntry",
    "SearchHit",
    "SearchIndex",
    "SearchQuery",
    "SearchResult",
    "SnippetPart",
    "search",
]
