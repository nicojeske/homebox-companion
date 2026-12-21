"""The one search function every caller goes through: the API, later the chat tools, pickers
and the quick-add duplicate check.

``search(index, query)`` reads a ``SearchIndex`` and answers a ``SearchQuery``. An empty query
lists **Recently added** (newest first). A typed query is matched typo-tolerantly and ranked
(``matching``; spec #41, Matching and ranking): highest score first, gone items always below
every item that isn't gone, newest first among equals. Each hit names the field its best match
came from with a snippet of it, and the result carries a corrected query when a word looks
misspelt (Did you mean). When a typed query has fewer than ``MAYBE_MEANT_BELOW`` hits, the
result also carries up to ``MAX_MAYBE_MEANT`` items found by meaning (**Maybe you meant**, ADR
0003): the query's vector against the item vectors (``vectors``), at least ``SIMILARITY_FLOOR``
similar, the filters applied, the hits left out. A query without a real word (only codes such as
``XK22`` or ``001-281``) gets none, nor does one without an available embedder.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from typing import Literal

from loguru import logger

from .embedder import SIMILARITY_FLOOR
from .index import SearchIndex
from .matching import (
    Quality,
    SnippetPart,
    Term,
    did_you_mean,
    fold,
    highlights,
    match_term,
    match_words,
    snippet,
    terms_of,
    words_of,
)
from .records import IndexedItem, LocationEntry, parse_time

PAGE_SIZE = 50
MAX_PLACES = 3
MAYBE_MEANT_BELOW = 5
"""A typed query with fewer hits than this gets Maybe you meant."""
MAX_MAYBE_MEANT = 5
MEANING_WORD_LETTERS = 3
"""Maybe you meant needs a query word of at least this many letters and no digit: a query of codes
only (an asset ID, a serial, "m8") has no meaning to look for."""

# The state fields the companion writes (mirrors ``server/services/companion_fields.py``; the
# library never imports ``server/``).
_LENT_TO = "Lent to"
_LENT_SINCE = "Lent since"
_DUE_BACK = "Due back"
_GONE_DATE = "Gone date"

type TagMode = Literal["all", "any"]
type StateFilter = Literal["any", "lent", "gone"]
type ListOrder = Literal["default", "az"]


@dataclass(frozen=True, slots=True)
class SearchQuery:
    q: str = ""
    offset: int = 0
    limit: int = PAGE_SIZE
    tags: tuple[str, ...] = ()
    """Tag ids to filter by."""
    tag_mode: TagMode = "all"
    """``all``: items carrying every Tag in ``tags``; ``any``: at least one."""
    location: str | None = None
    """A location id: items in it or anywhere below it."""
    state: StateFilter = "any"
    """``lent``: items with a loan (not gone); ``gone``: archived items."""
    today: date | None = None
    """The device's date, for overdue loans (the server's date when ``None``; the API always passes it)."""
    order: ListOrder = "default"
    """Without a typed query: ``default`` orders as Search does (see ``search``); ``az`` lists A-Z
    by name whatever the filters, gone items after every item that isn't (chat's ``list_items``)."""

    @property
    def filtered(self) -> bool:
        return bool(self.tags) or self.location is not None or self.state != "any"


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
    places: list[LocationEntry] = field(default_factory=list)
    """Up to ``MAX_PLACES`` locations whose name matches a typed query (empty without one)."""
    maybe_meant: list[SearchHit] = field(default_factory=list)
    """Up to ``MAX_MAYBE_MEANT`` items similar in meaning to a typed query with fewer than
    ``MAYBE_MEANT_BELOW`` hits, none of them a hit, most similar first (gone ones last); ``score``
    is the cosine similarity. Empty without a typed query or an available embedder."""


def _newest_first(items: list[IndexedItem]) -> list[IndexedItem]:
    return sorted(items, key=lambda item: parse_time(item.created_at), reverse=True)


def _day(text: str | None) -> date | None:
    try:
        return date.fromisoformat(text) if text else None
    except ValueError:
        return None


def _filter(index: SearchIndex, query: SearchQuery) -> set[str] | None:
    """Ids of the items passing the filters, or ``None`` when no filter is set."""
    if not query.filtered:
        return None
    below: set[str] | None = None
    if query.location is not None:
        below = {query.location} | {
            location_id
            for location_id in index.locations
            if any(segment.id == query.location for segment in index.location_path(location_id))
        }
    wanted = set(query.tags)
    keep: set[str] = set()
    for item in index.items.values():
        if below is not None and index.location_of(item) not in below:
            continue
        if wanted:
            have = wanted.intersection(item.tag_ids)
            if (have != wanted) if query.tag_mode == "all" else not have:
                continue
        if query.state == "gone" and not item.gone:
            continue
        if query.state == "lent" and (item.gone or not item.field(_LENT_TO)):
            continue
        keep.add(item.id)
    return keep


def _az(items: list[IndexedItem]) -> list[IndexedItem]:
    return sorted(items, key=lambda item: (fold(item.name), item.name, item.id))


def _lent_order(items: list[IndexedItem], today: date) -> list[IndexedItem]:
    """Overdue first (most overdue on top), then by due date, then undated loans by Lent since
    (oldest first; no date last)."""
    far = date.max

    def key(item: IndexedItem) -> tuple[int, date, date, str]:
        due = _day(item.field(_DUE_BACK))
        since = _day(item.field(_LENT_SINCE)) or far
        if due is None:
            return (2, far, since, fold(item.name))
        return (0 if due < today else 1, due, since, fold(item.name))

    return sorted(items, key=key)


def _gone_order(items: list[IndexedItem]) -> list[IndexedItem]:
    """Newest Gone date first; gone items without a date last."""

    def key(item: IndexedItem) -> tuple[int, int]:
        gone_on = _day(item.field(_GONE_DATE))
        return (0, -gone_on.toordinal()) if gone_on else (1, 0)

    return sorted(_newest_first(items), key=key)


def _places(index: SearchIndex, terms: list[Term]) -> list[LocationEntry]:
    """Up to ``MAX_PLACES`` locations whose name matches every term by the same word rules as
    items (exact, prefix for short terms and the last one, typos within the budget): exact names
    first, then names starting with the query, then names without a typo, the fuller ones first."""
    phrase = " ".join(term.text for term in terms)
    scored: list[tuple[tuple[int, int, str], LocationEntry]] = []
    for entry in index.location_entries():
        name = fold(entry.location.name)
        words = list(dict.fromkeys(word.text for word in words_of(entry.location.name)))
        matched = [match_words(term, words) for term in terms]
        if not all(matched):
            continue
        typo = any(all(m.quality == Quality.FUZZY for m in found.values()) for found in matched)
        rank = 0 if name == phrase else 1 if name.startswith(phrase) else 3 if typo else 2
        scored.append(((rank, -entry.item_count, name), entry))
    scored.sort(key=lambda pair: pair[0])
    return [entry for _, entry in scored[:MAX_PLACES]]


def _maybe_meant(index: SearchIndex, q: str, allowed: set[str] | None, shown: set[str]) -> list[SearchHit]:
    """Items closest in meaning to ``q`` (see ``SearchResult.maybe_meant``)."""
    embedder = index.embedder()
    if embedder is None or not embedder.available or index.vectors.model_id != embedder.model_id:
        return []
    try:
        vector = embedder.embed_query(q)
    except Exception as error:
        logger.warning(f"Maybe you meant: embedding the query failed: {error!r}")
        return []

    def keep(item_id: str) -> bool:
        return item_id in index.items and item_id not in shown and (allowed is None or item_id in allowed)

    nearest = index.vectors.nearest(vector, floor=SIMILARITY_FLOOR, keep=keep)
    ordered = sorted(nearest, key=lambda pair: index.items[pair[0]].gone)  # stable: by similarity within
    return [SearchHit(index.items[item_id], score=score) for item_id, score in ordered[:MAX_MAYBE_MEANT]]


def _wants_meaning(terms: list[Term], hits: int) -> bool:
    """Few hits, and a word with a meaning (see ``MEANING_WORD_LETTERS``)."""
    has_word = any(len(term.text) >= MEANING_WORD_LETTERS and term.text.isalpha() for term in terms)
    return hits < MAYBE_MEANT_BELOW and has_word


def search(index: SearchIndex, query: SearchQuery) -> SearchResult:
    """Answer ``query`` from ``index`` (whatever it holds so far while a first build runs)."""
    terms = terms_of(query.q)
    allowed = _filter(index, query)
    if not terms:
        items = [item for item in index.items.values() if allowed is None or item.id in allowed]
        if query.order == "az":
            items = sorted(_az(items), key=lambda item: item.gone)
        elif allowed is None:
            items = _newest_first(items)
        elif query.state == "lent":
            items = _lent_order(items, query.today or date.today())
        elif query.state == "gone":
            items = _gone_order(items)
        else:
            items = _az(items)
        page = items[query.offset : query.offset + query.limit]
        return SearchResult(hits=[SearchHit(item) for item in page], total=len(items))

    corpus = index.corpus
    matches = [match_term(corpus, term) for term in terms]
    found = set(matches[0].best).intersection(*(m.best for m in matches[1:]), index.items)
    if allowed is not None:
        found &= allowed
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
    return SearchResult(
        hits=hits,
        total=len(ranked),
        did_you_mean=did_you_mean(corpus, query.q, terms),
        places=_places(index, terms),
        maybe_meant=_maybe_meant(index, query.q, allowed, found) if _wants_meaning(terms, len(found)) else [],
    )
