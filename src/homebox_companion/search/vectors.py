"""The vectors behind "Maybe you meant" (spec #41; ADR 0003): one per item, from its embedding
text, kept with the model id that made them.

An item's **embedding text** is its name, Tag names, description, manufacturer, model and the
last segment of its location path, joined with " · " (the text the similarity floor was measured
with). A vector is recomputed only when that text changes (``ItemVectors`` keeps a key of the text
each vector was made from); vectors of another model are all dropped and made again.
"""

from __future__ import annotations

import base64
import hashlib
from collections.abc import Callable, Iterable, Sequence
from typing import Any, Protocol

import numpy as np

from .records import IndexedItem


class TextEmbedder(Protocol):
    """What the index needs of an embedder (``embedder.Embedder``; tests pass a fake)."""

    model_id: str

    @property
    def available(self) -> bool: ...

    def embed_texts(self, texts: Sequence[str]) -> np.ndarray: ...

    def embed_query(self, text: str) -> np.ndarray: ...


type EmbedderSource = Callable[[], TextEmbedder | None]
"""Gives the shared embedder when asked (the server's is set at startup), or ``None``."""


def no_embedder() -> TextEmbedder | None:
    return None


def embedding_text(item: IndexedItem, tag_names: Iterable[str], place: str | None) -> str:
    """The text an item's vector is made from; ``place`` is the last segment of its location path."""
    parts = [item.name, *tag_names, item.description, item.manufacturer, item.model, place or ""]
    return " · ".join(part.strip() for part in parts if part and part.strip())


def _key(text: str) -> str:
    return hashlib.blake2b(text.encode("utf-8"), digest_size=12).hexdigest()


class ItemVectors:
    """Item vectors by item id, all made by the model ``model_id`` (``None``: none made yet)."""

    def __init__(self, model_id: str | None = None) -> None:
        self.model_id = model_id
        self._keys: dict[str, str] = {}
        self._vectors: dict[str, np.ndarray] = {}
        self._matrix: tuple[list[str], np.ndarray] | None = None

    def __len__(self) -> int:
        return len(self._vectors)

    def __contains__(self, item_id: object) -> bool:
        return item_id in self._vectors

    def copy(self) -> ItemVectors:
        """A copy that later changes to this one don't reach (vectors are replaced, never changed)."""
        copy = ItemVectors(self.model_id)
        copy._keys, copy._vectors = dict(self._keys), dict(self._vectors)
        return copy

    def reset(self, model_id: str) -> None:
        """Drop every vector: the next ones come from ``model_id``."""
        self.model_id = model_id
        self._keys.clear()
        self._vectors.clear()
        self._matrix = None

    def prune(self, keep: Iterable[str]) -> bool:
        """Drop the vectors of items not in ``keep``; True when any was dropped."""
        gone = self._vectors.keys() - set(keep)
        for item_id in gone:
            del self._vectors[item_id], self._keys[item_id]
        if gone:
            self._matrix = None
        return bool(gone)

    def outdated(self, texts: dict[str, str]) -> dict[str, str]:
        """Of ``texts`` (embedding text by item id), those with no vector made from that text."""
        return {item_id: text for item_id, text in texts.items() if self._keys.get(item_id) != _key(text)}

    def put(self, texts: Sequence[tuple[str, str]], vectors: np.ndarray) -> None:
        """Store each item's vector (rows in the order of ``texts``) with the text it was made from."""
        for (item_id, text), vector in zip(texts, vectors, strict=True):
            self._keys[item_id] = _key(text)
            self._vectors[item_id] = np.asarray(vector, dtype=np.float32)
        self._matrix = None

    def nearest(self, query: np.ndarray, *, floor: float, keep: Callable[[str], bool]) -> list[tuple[str, float]]:
        """Items whose vector has a cosine similarity of at least ``floor`` to ``query`` (vectors are
        normalised: the dot product), most similar first, only those ``keep`` accepts."""
        if not self._vectors:
            return []
        if self._matrix is None:
            ids = list(self._vectors)
            self._matrix = (ids, np.stack([self._vectors[item_id] for item_id in ids]))
        ids, matrix = self._matrix
        scores = matrix @ np.asarray(query, dtype=np.float32)
        found = [(ids[row], float(scores[row])) for row in np.flatnonzero(scores >= floor)]
        found = [(item_id, score) for item_id, score in found if keep(item_id)]
        return sorted(found, key=lambda pair: -pair[1])

    # -- snapshot --------------------------------------------------------------------------

    def to_snapshot(self) -> dict[str, Any]:
        """Plain data for the snapshot: each vector as base64 of its float32 bytes."""
        return {
            "model_id": self.model_id,
            "items": {
                item_id: [self._keys[item_id], base64.b64encode(vector.astype("<f4").tobytes()).decode("ascii")]
                for item_id, vector in self._vectors.items()
            },
        }

    @classmethod
    def from_snapshot(cls, data: dict[str, Any] | None) -> ItemVectors:
        """The vectors ``to_snapshot`` wrote (raises ``KeyError``/``TypeError``/``ValueError`` on a
        snapshot that doesn't fit)."""
        vectors = cls(data["model_id"] if data else None)
        for item_id, (key, encoded) in (data or {}).get("items", {}).items():
            vectors._keys[item_id] = str(key)
            vectors._vectors[item_id] = np.frombuffer(base64.b64decode(encoded), dtype="<f4").astype(np.float32)
        return vectors
