"""Typo-tolerant, ranked matching of typed queries (spec #41, Matching and ranking, Did you mean).

Text is folded before it is compared: case and accents are ignored (``ä`` matches ``a``, ``ß``
matches ``ss``) and it splits into words at anything that isn't a letter or digit. A query's
words are its **terms**; every term must match some field of an item:

- **exact**: the term is a word of the field;
- **prefix**: the term starts a word of the field, for terms under 4 letters and for the last
  term (the user is still typing it);
- **infix**: the term appears anywhere in a code field (asset ID, serial, model, ``Barcode``)
  with its punctuation dropped, so a fragment of ``XK-22-9981`` such as ``229`` finds it;
- **fuzzy**: the term is within 1 edit of a word (terms of 4 to 7 letters) or 2 (8 or more);
  the last term also fuzzily matches the start of a word. Edits are optimal string alignment
  (a swap of two neighbours is one edit), computed by ``rapidfuzz``.

A term's score is its field's weight plus the match's quality; field weights are ten apart, so a
stronger field always wins over a better match in a weaker one, and within a field exact beats
prefix beats infix beats fuzzy. An item's score is the sum of its terms' best scores. Ordering
(gone items last) is the search function's (``query.search``).

**Did you mean**: a term of 4 letters or more (without digits) that is no word of the inventory
but within its typo budget of a word of an item's name, Tags, manufacturer or model is replaced
by the closest such word (fewest edits, then the most used).

Everything derived from the index (each field's words, which items hold a word) lives in a
``Corpus``, which the index keeps (``SearchIndex.corpus``) and rebuilds when its ``revision``
moves; a field's words are cached by its text, so a rebuild only tokenizes text it hasn't seen.
"""

from __future__ import annotations

import re
import unicodedata
from collections import Counter, defaultdict
from collections.abc import Container
from dataclasses import dataclass
from enum import IntEnum
from typing import TYPE_CHECKING

from rapidfuzz import process
from rapidfuzz.distance import OSA

from .records import IndexedItem

if TYPE_CHECKING:
    from .index import SearchIndex

_WORD = re.compile(r"[^\W_]+")
_SPACE = re.compile(r"\s")

BARCODE_FIELD = "Barcode"
"""The custom field a scanned barcode is kept in (weighted like the serial)."""

SNIPPET_LENGTH = 80
"""Characters of a long field shown around its first match."""
_SNIPPET_LEAD = 24
"""Characters kept before the first match in a cut snippet."""


def fold(text: str) -> str:
    """``text`` lower-cased with accents dropped (``Straße`` → ``strasse``, ``Bäume`` → ``baume``)."""
    if text.isascii():
        return text.lower()
    decomposed = unicodedata.normalize("NFKD", text.casefold())
    return "".join(char for char in decomposed if not unicodedata.combining(char))


def typo_budget(term: str) -> int:
    """Edits a term may be off by: none under 4 letters, 1 for 4 to 7, 2 for 8 or more."""
    if len(term) < 4:
        return 0
    return 1 if len(term) <= 7 else 2


# -- fields --------------------------------------------------------------------------------


class Tier(IntEnum):
    """Field weights, strongest first (spec #41, Field weights)."""

    NAME = 0
    CODE = 1
    """Asset ID, Tags, manufacturer, model, ``Barcode``, serial."""
    LOCATION = 2
    TEXT = 3
    """Description, notes and every other custom field."""


_TIER_WEIGHT = 10.0


@dataclass(frozen=True, slots=True)
class Word:
    """One word of a field: ``text`` folded, ``start``/``end`` its span in the field's text.
    ``aligned``: each folded character stands for one character of the span (true for plain
    letters and digits), so part of the word can be highlighted."""

    text: str
    start: int
    end: int
    aligned: bool


def words_of(text: str) -> tuple[Word, ...]:
    """The folded words of ``text`` with their spans in it."""
    found: list[Word] = []
    for match in _WORD.finditer(text):
        parts = _WORD.findall(fold(match.group()))
        aligned = len(parts) == 1 and len(parts[0]) == match.end() - match.start()
        found.extend(Word(part, match.start(), match.end(), aligned) for part in parts)
    return tuple(found)


@dataclass(frozen=True, slots=True)
class FieldText:
    """One searchable field of an item. ``key`` names the kind of field (``name``, ``asset_id``,
    ``tags``, ``manufacturer``, ``model``, ``barcode``, ``serial``, ``location``, ``description``,
    ``notes``, ``field`` for any other custom field); ``label`` is what a match line shows
    ("Serial", "Notes", a custom field's own name). An item has one ``tags`` field per Tag."""

    key: str
    label: str
    tier: Tier
    text: str
    words: tuple[Word, ...]
    code: str | None
    """Code fields only: the folded words joined, punctuation dropped (``xk229981``)."""


_CODE_KEYS = frozenset({"asset_id", "model", "barcode", "serial"})
_SUGGESTION_KEYS = frozenset({"name", "tags", "manufacturer", "model"})


# -- the corpus ----------------------------------------------------------------------------


class Corpus:
    """What matching needs from one index revision: each item's fields, and for each word the
    fields holding it (``postings``: item id and field position)."""

    def __init__(self, index: SearchIndex, words_cache: dict[str, tuple[Word, ...]] | None = None) -> None:
        self.revision = index.revision
        old = words_cache or {}
        self._words: dict[str, tuple[Word, ...]] = {}
        self.fields: dict[str, list[FieldText]] = {}
        self.postings: dict[str, list[tuple[str, int]]] = defaultdict(list)
        self.codes: list[tuple[str, int, str]] = []
        suggestions: Counter[str] = Counter()
        self._surface: dict[str, str] = {}
        locations = {location_id: self._location_text(index, location_id) for location_id in index.locations}
        for item in index.items.values():
            fields = self._fields(index, item, locations, old)
            self.fields[item.id] = fields
            for position, field in enumerate(fields):
                for word in field.words:
                    self.postings[word.text].append((item.id, position))
                    if field.key in _SUGGESTION_KEYS and not any(char.isdigit() for char in word.text):
                        suggestions[word.text] += 1
                        self._surface.setdefault(word.text, field.text[word.start : word.end].lower())
                if field.code:
                    self.codes.append((item.id, position, field.code))
        self.vocabulary = list(self.postings)
        self.suggestions = suggestions
        self.suggestion_words = list(suggestions)

    @staticmethod
    def _location_text(index: SearchIndex, location_id: str) -> str:
        return " › ".join(location.name for location in index.location_path(location_id))

    @staticmethod
    def _item_location_text(index: SearchIndex, item: IndexedItem, locations: dict[str, str]) -> str:
        """The item's path as text: from ``locations`` when it sits in a location, else built
        through its container items."""
        if item.parent_id in locations:
            return locations[item.parent_id]
        return " › ".join(segment.name for segment in index.path(item))

    def _text(self, text: str, old: dict[str, tuple[Word, ...]]) -> tuple[Word, ...]:
        words = self._words.get(text)
        if words is None:
            words = old.get(text)
            if words is None:
                words = words_of(text)
            self._words[text] = words
        return words

    def _fields(
        self, index: SearchIndex, item: IndexedItem, locations: dict[str, str], old: dict[str, tuple[Word, ...]]
    ) -> list[FieldText]:
        entries: list[tuple[str, str, Tier, str]] = [
            ("name", "Name", Tier.NAME, item.name),
            ("asset_id", "Asset ID", Tier.CODE, item.asset_id),
            *(("tags", "Tag", Tier.CODE, name) for name in index.tag_names(item)),
            ("manufacturer", "Manufacturer", Tier.CODE, item.manufacturer),
            ("model", "Model", Tier.CODE, item.model),
            ("serial", "Serial", Tier.CODE, item.serial),
            ("location", "Location", Tier.LOCATION, self._item_location_text(index, item, locations)),
            ("description", "Description", Tier.TEXT, item.description),
            ("notes", "Notes", Tier.TEXT, item.notes),
        ]
        for name, text in item.fields:
            if name == BARCODE_FIELD:
                entries.append(("barcode", BARCODE_FIELD, Tier.CODE, text))
            else:
                entries.append(("field", name, Tier.TEXT, text))
        fields: list[FieldText] = []
        for key, label, tier, text in entries:
            words = self._text(text, old) if text else ()
            if not words:
                continue
            code = "".join(word.text for word in words) if key in _CODE_KEYS else None
            fields.append(FieldText(key, label, tier, text, words, code))
        return fields

    @property
    def words_cache(self) -> dict[str, tuple[Word, ...]]:
        return self._words

    def surface(self, word: str) -> str:
        """How a suggested word is written in the inventory (lower case, accents kept)."""
        return self._surface.get(word, word)


# -- terms ---------------------------------------------------------------------------------


class Quality(IntEnum):
    FUZZY = 0
    INFIX = 1
    PREFIX = 2
    EXACT = 3


_QUALITY_SCORE = {Quality.EXACT: 3.0, Quality.PREFIX: 2.0, Quality.INFIX: 1.5, Quality.FUZZY: 1.0}


@dataclass(frozen=True, slots=True)
class Term:
    """One query word, folded; ``start``/``end``: its span in the query as typed."""

    text: str
    start: int
    end: int
    last: bool


def terms_of(query: str) -> list[Term]:
    words = words_of(query)
    return [Term(word.text, word.start, word.end, i == len(words) - 1) for i, word in enumerate(words)]


@dataclass(frozen=True, slots=True)
class WordMatch:
    quality: Quality
    edits: int = 0

    @property
    def score(self) -> float:
        return _QUALITY_SCORE[self.quality] - 0.25 * max(self.edits - 1, 0)


def _word_matches(corpus: Corpus, term: Term) -> dict[str, WordMatch]:
    """Every word of the corpus the term matches, and how well."""
    return match_words(term, corpus.vocabulary, corpus.postings)


def match_words(term: Term, vocabulary: list[str], known: Container[str] | None = None) -> dict[str, WordMatch]:
    """Every word of ``vocabulary`` (folded, no repeats) the term matches by the word rules above,
    and how well. ``known``: the same words, for a fast exact lookup."""
    text = term.text
    prefix = term.last or len(text) < 4
    found: dict[str, WordMatch] = {}
    if text in (vocabulary if known is None else known):
        found[text] = WordMatch(Quality.EXACT)
    if prefix:
        for word in vocabulary:
            if word != text and word.startswith(text):
                found[word] = WordMatch(Quality.PREFIX)
    budget = typo_budget(text)
    if budget:
        for word, edits, _ in process.extract(text, vocabulary, scorer=OSA.distance, score_cutoff=budget, limit=None):
            found.setdefault(word, WordMatch(Quality.FUZZY, int(edits)))
        if term.last:
            starts = [word[: len(text)] for word in vocabulary]
            for _, edits, position in process.extract(
                text, starts, scorer=OSA.distance, score_cutoff=budget, limit=None
            ):
                word = vocabulary[position]
                if len(word) > len(text):
                    found.setdefault(word, WordMatch(Quality.FUZZY, int(edits)))
    return found


def _code_match(term: str, code: str) -> WordMatch | None:
    if len(term) < 2:
        return None
    at = code.find(term)
    if at < 0:
        return None
    if code == term:
        return WordMatch(Quality.EXACT)
    return WordMatch(Quality.PREFIX if at == 0 else Quality.INFIX)


@dataclass(frozen=True, slots=True)
class TermMatches:
    """One term's matches: corpus words it matches, and per item its best field and score."""

    term: Term
    words: dict[str, WordMatch]
    best: dict[str, tuple[float, int]]
    """Item id → (score, position of the field in ``Corpus.fields[item id]``)."""


def match_term(corpus: Corpus, term: Term) -> TermMatches:
    words = _word_matches(corpus, term)
    best: dict[str, tuple[float, int]] = {}

    def offer(item_id: str, position: int, match: WordMatch) -> None:
        tier = corpus.fields[item_id][position].tier
        score = (len(Tier) - tier) * _TIER_WEIGHT + match.score
        if item_id not in best or score > best[item_id][0]:
            best[item_id] = (score, position)

    for word, match in words.items():
        for item_id, position in corpus.postings[word]:
            offer(item_id, position, match)
    for item_id, position, code in corpus.codes:
        match = _code_match(term.text, code)
        if match is not None:
            offer(item_id, position, match)
    return TermMatches(term, words, best)


# -- Did you mean --------------------------------------------------------------------------


def did_you_mean(corpus: Corpus, query: str, terms: list[Term]) -> str | None:
    """The query with each misspelt term replaced by its closest inventory word, or ``None``
    when no term needs it."""
    corrected = query
    changed = False
    for term in reversed(terms):  # right to left, so earlier spans stay valid
        text = term.text
        budget = typo_budget(text)
        if not budget or text in corpus.postings or any(char.isdigit() for char in text):
            continue
        candidates = process.extract(
            text, corpus.suggestion_words, scorer=OSA.distance, score_cutoff=budget, limit=None
        )
        if not candidates:
            continue
        word = min(candidates, key=lambda c: (c[1], -corpus.suggestions[c[0]], c[0]))[0]
        corrected = corrected[: term.start] + corpus.surface(word) + corrected[term.end :]
        changed = True
    return corrected if changed else None


# -- snippets ------------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class SnippetPart:
    """A piece of a match line: ``match`` pieces are the matched text, shown highlighted."""

    text: str
    match: bool = False


def _code_spans(field: FieldText, term: str) -> list[tuple[int, int]]:
    """Where ``term`` sits in the field's text when it matched its code (punctuation dropped):
    one span, punctuation between its words included."""
    if field.code is None or len(term) < 2:
        return []
    at = field.code.find(term)
    if at < 0:
        return []
    stop = at + len(term)
    span: tuple[int, int] | None = None
    offset = 0
    for word in field.words:
        first, last = max(at, offset), min(stop, offset + len(word.text))
        if first < last:
            if word.aligned:
                start, end = word.start + first - offset, word.start + last - offset
            else:
                start, end = word.start, word.end
            span = (span[0], end) if span else (start, end)
        offset += len(word.text)
    return [span] if span else []


def highlights(field: FieldText, matches: list[TermMatches]) -> list[tuple[int, int]]:
    """Spans of the field's text that any term matched, merged and in order."""
    spans: list[tuple[int, int]] = []
    for term_matches in matches:
        term = term_matches.term.text
        for word in field.words:
            match = term_matches.words.get(word.text)
            if match is None:
                continue
            if match.quality is Quality.PREFIX and word.aligned:
                spans.append((word.start, word.start + len(term)))
            else:
                spans.append((word.start, word.end))
        spans.extend(_code_spans(field, term))
    merged: list[tuple[int, int]] = []
    for start, end in sorted(spans):
        if merged and start <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(merged[-1][1], end))
        else:
            merged.append((start, end))
    return merged


def snippet(text: str, spans: list[tuple[int, int]]) -> tuple[SnippetPart, ...]:
    """The field's text around its matches, on one line: whole when short, otherwise
    ``SNIPPET_LENGTH`` characters from shortly before the first match, cut at spaces, with "…"
    where text was left out."""
    flat = _SPACE.sub(" ", text)
    start, end = 0, len(flat)
    if len(flat) > SNIPPET_LENGTH:
        first = spans[0][0] if spans else 0
        start = max(0, first - _SNIPPET_LEAD)
        if start:
            space = flat.find(" ", start, first)
            start = space + 1 if space >= 0 else start
        end = min(len(flat), start + SNIPPET_LENGTH)
        if end < len(flat):
            space = flat.rfind(" ", max(first, start), end)
            end = space if space > first else end
    parts: list[SnippetPart] = []
    cursor = start
    for span_start, span_end in spans:
        span_start, span_end = max(span_start, start), min(span_end, end)
        if span_start >= span_end:
            continue
        if cursor < span_start:
            parts.append(SnippetPart(flat[cursor:span_start]))
        parts.append(SnippetPart(flat[span_start:span_end], match=True))
        cursor = span_end
    if cursor < end:
        parts.append(SnippetPart(flat[cursor:end]))
    if start > 0:
        parts.insert(0, SnippetPart("…"))
    if end < len(flat):
        parts.append(SnippetPart("…"))
    return _merge_plain(parts)


def _merge_plain(parts: list[SnippetPart]) -> tuple[SnippetPart, ...]:
    merged: list[SnippetPart] = []
    for part in parts:
        if merged and not part.match and not merged[-1].match:
            merged[-1] = SnippetPart(merged[-1].text + part.text)
        else:
            merged.append(part)
    return tuple(merged)
