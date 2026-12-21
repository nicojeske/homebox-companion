"""The server loads the embedder at startup, and a missing or turned-off model never stops it."""

from __future__ import annotations

import asyncio

import pytest

from homebox_companion.core.config import Settings
from server.dependencies import embedder_holder, get_embedder, start_embedder

pytestmark = pytest.mark.unit


@pytest.fixture(autouse=True)
def _reset_holder():
    yield
    embedder_holder.reset()


def test_startup_with_semantic_search_off_shares_an_unavailable_embedder(tmp_path):
    embedder = asyncio.run(start_embedder(Settings(search_semantic=False, search_model_dir=str(tmp_path))))

    assert get_embedder() is embedder
    assert embedder.available is False
    assert embedder.reason is not None and "HBC_SEARCH_SEMANTIC" in embedder.reason


def test_startup_without_the_model_files_still_completes(tmp_path):
    embedder = asyncio.run(start_embedder(Settings(search_model_dir=str(tmp_path / "missing"))))

    assert get_embedder() is embedder
    assert embedder.available is False
    assert embedder.reason is not None and str(tmp_path / "missing") in embedder.reason
