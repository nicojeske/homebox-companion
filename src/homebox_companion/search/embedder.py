"""Local text embedder for "Maybe you meant" (ADR 0003).

A small multilingual model (see ``embedding_model``) run with ONNX Runtime on the server's CPU.
Vectors are L2-normalised, so the cosine similarity of two vectors is their dot product, and
``SIMILARITY_FLOOR`` applies to that.

The embedder never stops the server: when it is turned off (``HBC_SEARCH_SEMANTIC=false``) or
the model fails to load, ``available`` is false and ``reason`` says why. Embedding is blocking
CPU work: async callers run it in a thread (``asyncio.to_thread``).
"""

from __future__ import annotations

import os
import threading
from collections.abc import Sequence
from pathlib import Path
from typing import TYPE_CHECKING

import numpy as np
from loguru import logger

from .embedding_model import DIMENSION, MODEL_FILE, MODEL_ID, TOKENIZER_FILE

if TYPE_CHECKING:
    import onnxruntime
    from tokenizers import Tokenizer

# The lowest cosine similarity a "Maybe you meant" item may have (ADR 0003: measured at 0.36,
# raised to 0.45 after the live review showed mostly noise between the two).
SIMILARITY_FLOOR = 0.45

_MAX_TOKENS = 128  # the model's max sequence length
_MAX_THREADS = 4  # more threads than this make a batch slower, not faster (ADR 0003)

_FETCH_HINT = "uv run python -m homebox_companion.search.embedding_model"


class EmbedderUnavailableError(RuntimeError):
    """Raised by ``embed_texts`` / ``embed_query`` when the embedder is not available."""


class Embedder:
    """Embeds item texts and queries with the local model.

    The model loads on the first use of ``available``, ``reason`` or an ``embed_*`` call, or
    when ``load()`` is called (the server does that at startup). Loading is thread-safe and
    happens once: a failed load is not retried.
    """

    model_id = MODEL_ID
    dimension = DIMENSION

    def __init__(self, model_dir: Path, *, enabled: bool = True) -> None:
        self._model_dir = model_dir
        self._enabled = enabled
        self._lock = threading.Lock()
        self._loaded = False
        self._reason: str | None = None
        self._session: onnxruntime.InferenceSession | None = None
        self._tokenizer: Tokenizer | None = None

    @property
    def available(self) -> bool:
        """True when the model is loaded and ``embed_*`` can be called."""
        self.load()
        return self._session is not None

    @property
    def reason(self) -> str | None:
        """Why the embedder is unavailable, in a sentence for Settings; None when it is available."""
        self.load()
        return self._reason

    def load(self) -> bool:
        """Load the model if not done yet. Never raises; returns ``available``."""
        with self._lock:
            if not self._loaded:
                self._loaded = True
                self._reason = self._load()
                if self._reason is None:
                    logger.info(f"Embedding model {MODEL_ID} loaded from {self._model_dir}")
                elif self._enabled:
                    logger.warning(f"Maybe you meant is off: {self._reason}")
                else:
                    logger.info(f"Maybe you meant is off: {self._reason}")
            return self._session is not None

    def embed_texts(self, texts: Sequence[str]) -> np.ndarray:
        """Embed texts: a float32 array of shape ``(len(texts), dimension)``, rows L2-normalised."""
        session, tokenizer = self._ready()
        return _embed(session, tokenizer, texts)

    def embed_query(self, text: str) -> np.ndarray:
        """Embed one query: a float32 vector of shape ``(dimension,)``, L2-normalised."""
        return self.embed_texts([text])[0]

    def _ready(self) -> tuple[onnxruntime.InferenceSession, Tokenizer]:
        self.load()
        if self._session is None or self._tokenizer is None:
            raise EmbedderUnavailableError(self._reason or "The embedding model is not loaded.")
        return self._session, self._tokenizer

    def _load(self) -> str | None:
        """Load the session and tokenizer; return the reason it failed, or None."""
        if not self._enabled:
            return "Turned off by HBC_SEARCH_SEMANTIC=false."
        model_path = self._model_dir / MODEL_FILE
        tokenizer_path = self._model_dir / TOKENIZER_FILE
        if not (model_path.is_file() and tokenizer_path.is_file()):
            return f"The embedding model is not in {self._model_dir}. Fetch it with: {_FETCH_HINT}"
        try:
            import onnxruntime
            from tokenizers import Tokenizer

            tokenizer = Tokenizer.from_file(str(tokenizer_path))
            tokenizer.enable_truncation(max_length=_MAX_TOKENS)
            tokenizer.no_padding()

            options = onnxruntime.SessionOptions()
            options.intra_op_num_threads = min(_MAX_THREADS, os.cpu_count() or 1)
            options.inter_op_num_threads = 1
            options.log_severity_level = 3  # errors only
            session = onnxruntime.InferenceSession(str(model_path), options, providers=["CPUExecutionProvider"])

            probe = _embed(session, tokenizer, ["probe"])
            if probe.shape != (1, DIMENSION):
                return f"The embedding model gives vectors of shape {probe.shape[1:]}, not ({DIMENSION},)."
        except Exception as e:  # noqa: BLE001 - a broken model turns the feature off, never the server
            return f"The embedding model failed to load: {e}"
        self._session, self._tokenizer = session, tokenizer
        return None


def _embed(session: onnxruntime.InferenceSession, tokenizer: Tokenizer, texts: Sequence[str]) -> np.ndarray:
    """Embed each text in a run of its own.

    The int8 model quantizes activations per run, so a text batched with others comes out
    slightly different (cosine 0.99) from the same text alone. Run alone, a vector depends only
    on its text, and it costs little (ADR 0003).
    """
    inputs = {i.name for i in session.get_inputs()}
    vectors = np.empty((len(texts), DIMENSION), dtype=np.float32)
    for row, encoding in enumerate(tokenizer.encode_batch(list(texts))):
        ids = np.array([encoding.ids], dtype=np.int64)
        mask = np.array([encoding.attention_mask], dtype=np.int64)
        feed = {"input_ids": ids, "attention_mask": mask}
        if "token_type_ids" in inputs:
            feed["token_type_ids"] = np.zeros_like(ids)
        hidden = np.asarray(session.run(None, feed)[0], dtype=np.float32)
        vectors[row] = mean_pool(hidden, mask)[0]
    return vectors


def mean_pool(hidden: np.ndarray, mask: np.ndarray) -> np.ndarray:
    """Average the token vectors the mask keeps, then L2-normalise each row (sentence-transformers' pooling)."""
    weights = mask[..., None].astype(np.float32)
    summed = (hidden * weights).sum(axis=1)
    pooled = summed / np.clip(weights.sum(axis=1), 1e-9, None)
    norms = np.linalg.norm(pooled, axis=1, keepdims=True)
    return (pooled / np.clip(norms, 1e-12, None)).astype(np.float32)
