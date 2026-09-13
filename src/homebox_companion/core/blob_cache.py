"""Byte-bounded in-memory cache for Homebox attachment images.

Attachment bytes are immutable: Homebox's attachment PUT only changes metadata
(title, primary flag), so replacing a photo is a delete + re-upload that yields a
new attachment ID. Caching by ID therefore needs no invalidation story — a changed
image is a changed key.

Cache keys are deliberately *not* token-scoped, so a second device or a fresh
session warms from the same entries. That trades per-group isolation for hit rate,
which is acceptable for the single-tenant self-hosted deployments this app targets.

Thread-safety follows the ``TokenValidator`` pattern in ``server/dependencies.py``:
a lock guards the mapping. In-flight de-duplication additionally collapses
concurrent requests for one key into a single upstream fetch, so a gallery that
requests every thumbnail at once hits Homebox at most once per image.
"""

from __future__ import annotations

import asyncio
import threading
import time
from collections import OrderedDict
from collections.abc import Awaitable, Callable

from loguru import logger

from .config import settings

# (stored_at, content, content_type)
_Entry = tuple[float, bytes, str]
_Loader = Callable[[], Awaitable[tuple[bytes, str]]]


class BlobCache:
    """LRU cache of binary payloads bounded by total bytes rather than entry count."""

    def __init__(self, *, max_bytes: int, ttl: int) -> None:
        self._max_bytes = max_bytes
        self._ttl = ttl
        self._entries: OrderedDict[str, _Entry] = OrderedDict()
        self._total_bytes = 0
        self._lock = threading.Lock()
        self._inflight: dict[str, asyncio.Future[tuple[bytes, str]]] = {}

    @property
    def total_bytes(self) -> int:
        with self._lock:
            return self._total_bytes

    def get(self, key: str) -> tuple[bytes, str] | None:
        """Return a cached payload, or None if absent or expired."""
        with self._lock:
            entry = self._entries.get(key)
            if entry is None:
                return None
            stored_at, content, content_type = entry
            if time.time() - stored_at > self._ttl:
                del self._entries[key]
                self._total_bytes -= len(content)
                return None
            self._entries.move_to_end(key)
            return content, content_type

    def put(self, key: str, content: bytes, content_type: str) -> None:
        """Store a payload, evicting least-recently-used entries to stay in budget."""
        size = len(content)
        # A single payload larger than the whole budget would evict everything else
        # only to be evicted itself — skip it rather than thrash the cache.
        if size > self._max_bytes:
            logger.debug(f"Blob cache: skipping {key} ({size:,} bytes exceeds budget)")
            return

        with self._lock:
            previous = self._entries.pop(key, None)
            if previous is not None:
                self._total_bytes -= len(previous[1])

            self._entries[key] = (time.time(), content, content_type)
            self._total_bytes += size

            while self._total_bytes > self._max_bytes and len(self._entries) > 1:
                evicted_key, evicted = self._entries.popitem(last=False)
                self._total_bytes -= len(evicted[1])
                logger.debug(f"Blob cache: evicted {evicted_key} ({len(evicted[1]):,} bytes)")

    async def get_or_load(self, key: str, loader: _Loader) -> tuple[bytes, str]:
        """Return the cached payload for ``key``, invoking ``loader`` at most once.

        Concurrent callers for the same key await a single shared load rather than
        each issuing their own upstream request.
        """
        cached = self.get(key)
        if cached is not None:
            return cached

        with self._lock:
            pending = self._inflight.get(key)
            is_leader = pending is None
            if pending is None:
                pending = asyncio.get_running_loop().create_future()
                self._inflight[key] = pending

        if not is_leader:
            # Shield so a cancelled follower does not cancel the shared load.
            return await asyncio.shield(pending)

        try:
            content, content_type = await loader()
        except BaseException as exc:
            with self._lock:
                self._inflight.pop(key, None)
            if not pending.done():
                pending.set_exception(exc)
                # Mark retrieved so asyncio stays quiet when no follower awaited it.
                pending.exception()
            raise

        self.put(key, content, content_type)
        with self._lock:
            self._inflight.pop(key, None)
        if not pending.done():
            pending.set_result((content, content_type))
        return content, content_type

    def reset(self) -> None:
        """Drop all cached payloads."""
        with self._lock:
            self._entries.clear()
            self._total_bytes = 0


# Singleton attachment cache — bounds configurable via HBC_ATTACHMENT_CACHE_*
attachment_cache = BlobCache(
    max_bytes=settings.attachment_cache_max_mb * 1024 * 1024,
    ttl=settings.attachment_cache_ttl,
)
