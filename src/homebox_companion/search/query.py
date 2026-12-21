"""The one search function every caller goes through: the API, later the chat tools, pickers
and the quick-add duplicate check.

``search(index, query)`` reads a ``SearchIndex`` and answers a ``SearchQuery``. An empty query
lists **Recently added** (newest first). A typed query is matched typo-tolerantly and ranked
(``matching``; spec #41, Matching and ranking): highest score first, gone items always below
every item that isn't gone, newest first among equals. Each hit names the field its best match
came from with a snippet of it, and the result carries a corrected query when a word looks
misspelt (Did you mean). Filters, places and Maybe you meant extend ``SearchQuery`` /
``SearchResult`` with fields of their own.
"""

from __future__ import annotations

from dataclasses import dataclass

from .index import SearchIndex
from .matching import SnippetPart, corpus_of, did_you_mean, highlights, match_term, snippet, terms_of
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
    """The kind of field the best match came from (``name``, ``asset_id``, ``tags``,
    ``manufacturer``, ``model``, ``barcode``, ``serial``, ``location``, ``description``, ``notes``,
    ``field`` for another custom field); ``None`` without a query."""
    match_label: str | None = None
    """That field as a match line names it: "Serial", "Notes", a custom field's own name."""
    snippet: tuple[SnippetPart, ...] = ()
    """The matched field's text around the match, matched pieces marked."""
    score: float = 0.0
    """How well the item matched (higher is better; 0 without a query)."""


@dataclass(frozen=True, slots=True)
class SearchResult:
    hits: list[SearchHit]
    """The page asked for (``offset``, ``limit``)."""
    total: int
    """Every hit, not only this page's."""
    did_you_mean: str | None = None
    """The query with misspelt words corrected from the inventory's own words, when any is."""


def _newest_first(items: list[IndexedItem]) -> list[IndexedItem]:
    return sorted(items, key=lambda item: parse_time(item.created_at), reverse=True)


def search(index: SearchIndex, query: SearchQuery) -> SearchResult:
    """Answer ``query`` from ``index`` (whatever it holds so far while a first build runs)."""
    terms = terms_of(query.q)
    if not terms:
        items = _newest_first(list(index.items.values()))
        page = items[query.offset : query.offset + query.limit]
        return SearchResult(hits=[SearchHit(item) for item in page], total=len(items))

    corpus = corpus_of(index)
    matches = [match_term(corpus, term) for term in terms]
    found = set(matches[0].best).intersection(*(m.best for m in matches[1:]))
    scores = {item_id: sum(m.best[item_id][0] for m in matches) for item_id in found}
    ranked = sorted(
        (index.items[item_id] for item_id in found),
        key=lambda item: (item.gone, -scores[item.id], -parse_time(item.created_at).timestamp()),
    )
    hits: list[SearchHit] = []
    for item in ranked[query.offset : query.offset + query.limit]:
        position = max((m.best[item.id] for m in matches), key=lambda best: best[0])[1]
        field = corpus.fields[item.id][position]
        hits.append(
            SearchHit(
                item,
                match_field=field.key,
                match_label=field.label,
                snippet=snippet(field.text, highlights(field, matches)),
                score=scores[item.id],
            )
        )
    return SearchResult(hits=hits, total=len(ranked), did_you_mean=did_you_mean(corpus, query.q, terms))
