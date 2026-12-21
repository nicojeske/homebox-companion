"""The local embedder behind "Maybe you meant" (ADR 0003)."""

from __future__ import annotations

import hashlib

import numpy as np
import pytest

from homebox_companion.search.embedder import SIMILARITY_FLOOR, Embedder, EmbedderUnavailableError, mean_pool
from homebox_companion.search.embedding_model import MODEL_FILE, TOKENIZER_FILE, default_model_dir, fetch

pytestmark = pytest.mark.unit

_MODEL_DIR = default_model_dir()
needs_model = pytest.mark.skipif(
    not ((_MODEL_DIR / MODEL_FILE).is_file() and (_MODEL_DIR / TOKENIZER_FILE).is_file()),
    reason="embedding model not fetched (uv run python -m homebox_companion.search.embedding_model)",
)


def test_turned_off_embedder_is_unavailable_and_says_why(tmp_path):
    embedder = Embedder(tmp_path, enabled=False)

    assert embedder.available is False
    assert embedder.reason is not None
    assert "HBC_SEARCH_SEMANTIC" in embedder.reason


def test_missing_model_files_leave_it_unavailable_naming_where_it_looked(tmp_path):
    embedder = Embedder(tmp_path / "nowhere")

    assert embedder.available is False
    assert embedder.reason is not None
    assert str(tmp_path / "nowhere") in embedder.reason


def test_a_model_that_fails_to_load_leaves_it_unavailable_without_raising(tmp_path):
    (tmp_path / "model.onnx").write_bytes(b"not an onnx model")
    (tmp_path / "tokenizer.json").write_text("{}")
    embedder = Embedder(tmp_path)

    assert embedder.load() is False
    assert embedder.available is False
    assert embedder.reason is not None
    assert embedder.reason.startswith("The embedding model failed to load")


def test_embedding_while_unavailable_raises_with_the_reason(tmp_path):
    embedder = Embedder(tmp_path, enabled=False)

    with pytest.raises(EmbedderUnavailableError, match="HBC_SEARCH_SEMANTIC"):
        embedder.embed_query("Wasserkocher")
    with pytest.raises(EmbedderUnavailableError):
        embedder.embed_texts(["Electric kettle"])


def test_mean_pool_averages_the_kept_tokens_and_normalises():
    hidden = np.array([[[3.0, 0.0], [0.0, 4.0], [100.0, 100.0]]], dtype=np.float32)
    mask = np.array([[1, 1, 0]])

    # mean of (3, 0) and (0, 4) is (1.5, 2), length 2.5; the padded token is ignored
    np.testing.assert_allclose(mean_pool(hidden, mask), [[0.6, 0.8]], rtol=1e-6)


def test_fetch_keeps_files_whose_checksum_matches(tmp_path):
    source = tmp_path / "source"
    source.mkdir()
    (source / "weights.bin").write_bytes(b"weights")
    files = {"model.onnx": ("weights.bin", hashlib.sha256(b"weights").hexdigest())}

    fetch(tmp_path / "model", base_url=source.as_uri(), files=files)

    assert (tmp_path / "model" / "model.onnx").read_bytes() == b"weights"


def test_fetch_refuses_a_file_whose_checksum_differs(tmp_path):
    source = tmp_path / "source"
    source.mkdir()
    (source / "weights.bin").write_bytes(b"tampered")
    files = {"model.onnx": ("weights.bin", hashlib.sha256(b"weights").hexdigest())}

    with pytest.raises(ValueError, match="sha256"):
        fetch(tmp_path / "model", base_url=source.as_uri(), files=files)
    assert list((tmp_path / "model").iterdir()) == []


@pytest.fixture(scope="module")
def real_embedder() -> Embedder:
    return Embedder(_MODEL_DIR)


@needs_model
def test_real_model_puts_wasserkocher_closer_to_a_kettle_than_to_an_unrelated_item(real_embedder):
    assert real_embedder.available, real_embedder.reason
    kettle, jacket = real_embedder.embed_texts(["Electric kettle", "Winter jacket"])
    query = real_embedder.embed_query("Wasserkocher")

    assert float(query @ kettle) > float(query @ jacket)
    assert float(query @ kettle) >= SIMILARITY_FLOOR


@needs_model
def test_real_model_gives_unit_vectors_of_its_dimension(real_embedder):
    vectors = real_embedder.embed_texts(["Cordless drill", "Akkuschrauber", "Hand saw"])

    assert vectors.shape == (3, real_embedder.dimension) == (3, 384)
    np.testing.assert_allclose(np.linalg.norm(vectors, axis=1), 1.0, rtol=1e-5)
    assert real_embedder.embed_texts([]).shape == (0, 384)
    np.testing.assert_allclose(real_embedder.embed_query("Akkuschrauber"), vectors[1], atol=1e-5)
