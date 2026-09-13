"""Tests for the attachment blob cache (byte-bounded LRU + in-flight dedup)."""

from __future__ import annotations

import asyncio
import time

import pytest

from homebox_companion.core.blob_cache import BlobCache

pytestmark = pytest.mark.unit


def test_put_and_get_round_trip() -> None:
    cache = BlobCache(max_bytes=1_000, ttl=60)

    cache.put("a", b"hello", "text/plain")

    assert cache.get("a") == (b"hello", "text/plain")


def test_get_missing_key_returns_none() -> None:
    cache = BlobCache(max_bytes=1_000, ttl=60)

    assert cache.get("missing") is None


def test_evicts_least_recently_used_when_over_budget() -> None:
    cache = BlobCache(max_bytes=10, ttl=60)

    cache.put("a", b"12345", "text/plain")  # 5 bytes
    cache.put("b", b"12345", "text/plain")  # 5 bytes, total = 10 (at budget)
    cache.put("c", b"12345", "text/plain")  # pushes total to 15, must evict

    # "a" was inserted first and never touched again, so it's evicted first.
    assert cache.get("a") is None
    assert cache.get("b") == (b"12345", "text/plain")
    assert cache.get("c") == (b"12345", "text/plain")


def test_get_refreshes_recency_so_it_survives_eviction() -> None:
    cache = BlobCache(max_bytes=10, ttl=60)

    cache.put("a", b"12345", "text/plain")
    cache.put("b", b"12345", "text/plain")
    cache.get("a")  # touch "a" so "b" becomes the least-recently-used entry
    cache.put("c", b"12345", "text/plain")

    assert cache.get("a") == (b"12345", "text/plain")
    assert cache.get("b") is None


def test_put_larger_than_budget_is_skipped() -> None:
    cache = BlobCache(max_bytes=10, ttl=60)

    cache.put("a", b"12345", "text/plain")
    cache.put("huge", b"x" * 100, "text/plain")

    assert cache.get("huge") is None
    assert cache.get("a") == (b"12345", "text/plain")


def test_entry_expires_after_ttl() -> None:
    cache = BlobCache(max_bytes=1_000, ttl=60)
    cache.put("a", b"12345", "text/plain")

    # Backdate the entry rather than sleeping in the test.
    with cache._lock:
        _, content, content_type = cache._entries["a"]
        cache._entries["a"] = (time.time() - 61, content, content_type)

    assert cache.get("a") is None


def test_reset_clears_all_entries() -> None:
    cache = BlobCache(max_bytes=1_000, ttl=60)
    cache.put("a", b"12345", "text/plain")

    cache.reset()

    assert cache.get("a") is None
    assert cache.total_bytes == 0


def test_get_or_load_uses_cache_on_second_call() -> None:
    cache = BlobCache(max_bytes=1_000, ttl=60)
    call_count = 0

    async def loader() -> tuple[bytes, str]:
        nonlocal call_count
        call_count += 1
        return b"payload", "image/jpeg"

    async def run() -> None:
        first = await cache.get_or_load("key", loader)
        second = await cache.get_or_load("key", loader)
        assert first == second == (b"payload", "image/jpeg")

    asyncio.run(run())
    assert call_count == 1


def test_get_or_load_dedupes_concurrent_calls() -> None:
    cache = BlobCache(max_bytes=1_000, ttl=60)
    call_count = 0

    async def loader() -> tuple[bytes, str]:
        nonlocal call_count
        call_count += 1
        await asyncio.sleep(0.01)
        return b"payload", "image/jpeg"

    async def run() -> None:
        results = await asyncio.gather(*(cache.get_or_load("key", loader) for _ in range(10)))
        assert all(r == (b"payload", "image/jpeg") for r in results)

    asyncio.run(run())
    assert call_count == 1


def test_get_or_load_propagates_loader_error_to_all_waiters() -> None:
    cache = BlobCache(max_bytes=1_000, ttl=60)

    async def failing_loader() -> tuple[bytes, str]:
        await asyncio.sleep(0.01)
        raise FileNotFoundError("missing")

    async def run() -> None:
        results = await asyncio.gather(
            *(cache.get_or_load("key", failing_loader) for _ in range(5)),
            return_exceptions=True,
        )
        assert all(isinstance(r, FileNotFoundError) for r in results)

    asyncio.run(run())
    # A failed load must not be cached, so a later call retries the loader.
    assert cache.get("key") is None


def test_get_or_load_retries_after_failure() -> None:
    cache = BlobCache(max_bytes=1_000, ttl=60)
    attempts = 0

    async def flaky_loader() -> tuple[bytes, str]:
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            raise RuntimeError("transient")
        return b"payload", "image/jpeg"

    async def run() -> tuple[bytes, str]:
        with pytest.raises(RuntimeError):
            await cache.get_or_load("key", flaky_loader)
        return await cache.get_or_load("key", flaky_loader)

    result = asyncio.run(run())
    assert result == (b"payload", "image/jpeg")
    assert attempts == 2
