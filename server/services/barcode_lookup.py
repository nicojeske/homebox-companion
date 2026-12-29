"""Product barcode lookup (spec #39): a proxy to UPCitemdb's free trial with a disk cache.

UPCitemdb's trial endpoint (``GET https://api.upcitemdb.com/prod/trial/lookup?upc=``)
needs no key and allows 100 requests a day per server. Its replies, probed live in
``tests/test_barcode_live.py``:

- **Hit:** 200, ``{"code": "OK", "total": 1, "items": [{title, brand, category, images, ...}]}``.
  Empty strings stand for missing brand or category; ``images`` can be empty.
- **Miss:** 200, ``{"code": "OK", "total": 0, "items": []}``. Its error table also lists
  404 ``NOT_FOUND`` for "no matched item", read as a miss too.
- **Limit reached:** 429 with ``"code": "EXCEED_LIMIT"`` (error table; every reply also
  carries ``X-RateLimit-Limit/Remaining/Reset``). 429 ``TOO_FAST`` is a burst limit,
  read as an error like any other failed reply.

The cache is one JSON file in the companion's data directory. **Hits are kept forever,
misses for 30 days**; a limit-reached or error reply is never stored. ``refresh`` skips
the cache once (Look up again) and replaces the entry, unless that lookup fails: then
the stored entry stays. Codes come in normalised (``product_barcodes``).

A hit's title is tidied (``tidy``, the AI) within ``TIDY_TIMEOUT_SECONDS``; the tidied title is
kept with the entry, so it is asked once. Without a model, or when it fails or takes too long, the
raw title is used and the next lookup of the code tries again.
"""

from __future__ import annotations

import asyncio
import json
import os
import time
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from enum import StrEnum
from pathlib import Path
from typing import Any

import httpx
from loguru import logger
from pydantic import BaseModel

BARCODE_LOOKUP_CACHE_FILE = "barcode_lookups.json"
"""The cache's file name in the companion's data directory."""
UPCITEMDB_TRIAL_URL = "https://api.upcitemdb.com/prod/trial/lookup"
MISS_TTL_SECONDS = 30 * 24 * 60 * 60
"""How long a miss is kept before UPCitemdb is asked again."""
REQUEST_TIMEOUT_SECONDS = 10.0
TIDY_TIMEOUT_SECONDS = 10.0
CACHE_VERSION = 2
"""2: a hit also has ``model`` and ``description``. Older hits lack the keys and are asked again (see ``_cached``)."""


class LookupStatus(StrEnum):
    HIT = "hit"
    MISS = "miss"
    LIMIT_REACHED = "limit_reached"
    """UPCitemdb's daily limit is used up; try again tomorrow."""
    ERROR = "error"
    """UPCitemdb could not be reached or answered with an error."""


class Product(BaseModel):
    """What a lookup found for a product barcode."""

    title: str
    brand: str | None = None
    image_url: str | None = None
    category: str | None = None
    """UPCitemdb's category path, e.g. ``"Office Supplies > ... > Pens"``."""
    model: str | None = None
    """The manufacturer's model number. Hits cached before this field existed lack it."""
    description: str | None = None
    """UPCitemdb's description; often empty. Hits cached before this field existed lack it."""


class LookupResult(BaseModel):
    code: str
    status: LookupStatus
    product: Product | None = None
    """Set for a hit only."""
    cached: bool = False
    """Served from the cache (a hit or a miss) rather than asked of UPCitemdb now."""
    looked_up_at: datetime | None = None
    """When UPCitemdb gave this hit or miss; ``None`` for limit-reached and errors."""


class BarcodeLookup:
    """Looks product barcodes up on UPCitemdb, through a cache file that survives restarts.

    Usage:
        lookup = BarcodeLookup(DATA_DIR / "barcode_lookups.json")
        result = await lookup.lookup("4006381333931")
        again = await lookup.lookup("4006381333931", refresh=True)
    """

    def __init__(
        self,
        cache_file: Path,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
        clock: Callable[[], float] = time.time,
        tidy: Callable[[Product], Awaitable[str]] | None = None,
    ) -> None:
        self._cache_file = cache_file
        self._transport = transport
        self._clock = clock
        self._tidy = tidy
        self._entries: dict[str, dict[str, Any]] | None = None
        self._locks: dict[str, asyncio.Lock] = {}

    async def lookup(self, code: str, *, refresh: bool = False) -> LookupResult:
        """Look ``code`` (a normalised GTIN-13 or EAN-8) up, from the cache when it can."""
        lock = self._locks.setdefault(code, asyncio.Lock())
        async with lock:
            cached = self._cached(code)
            if cached is not None and not refresh and not self._old_shape(code):
                if not (self._load().get(code) or {}).get("tidied") and await self._tidied(cached):
                    self._store(cached, tidied=True)
                return cached
            result = await self._ask_upcitemdb(code)
            if result.status in (LookupStatus.HIT, LookupStatus.MISS):
                self._store(result, tidied=await self._tidied(result))
            elif cached is not None and self._old_shape(code):
                return cached  # the limit or a failure must not hide a hit we already have
            return result

    async def _tidied(self, result: LookupResult) -> bool:
        """Replace a hit's title by the tidied one; False leaves the raw title."""
        if self._tidy is None or result.product is None:
            return False
        try:
            async with asyncio.timeout(TIDY_TIMEOUT_SECONDS):
                title = await self._tidy(result.product)
        except Exception as e:  # any failure of the model: the raw title does
            logger.warning(f"Could not tidy the title of {result.code}: {e}")
            return False
        if not title:
            return False
        result.product.title = title
        return True

    # --- cache --------------------------------------------------------------

    def _load(self) -> dict[str, dict[str, Any]]:
        if self._entries is None:
            self._entries = {}
            try:
                data = json.loads(self._cache_file.read_text(encoding="utf-8"))
                self._entries = dict(data["entries"])
            except FileNotFoundError:
                pass
            except (ValueError, KeyError, TypeError) as e:
                logger.warning(f"Barcode lookup cache {self._cache_file} is unreadable, starting empty: {e}")
        return self._entries

    def _old_shape(self, code: str) -> bool:
        """A cached hit from before ``model`` and ``description`` were kept: asked again, once."""
        product = (self._load().get(code) or {}).get("product")
        return bool(product) and "model" not in product

    def _cached(self, code: str) -> LookupResult | None:
        entry = self._load().get(code)
        if entry is None:
            return None
        status = LookupStatus(entry["status"])
        looked_up_at = float(entry["looked_up_at"])
        if status is LookupStatus.MISS and self._clock() - looked_up_at > MISS_TTL_SECONDS:
            return None
        product = Product.model_validate(entry["product"]) if entry.get("product") else None
        return LookupResult(
            code=code,
            status=status,
            product=product,
            cached=True,
            looked_up_at=datetime.fromtimestamp(looked_up_at, UTC),
        )

    def _store(self, result: LookupResult, *, tidied: bool = False) -> None:
        entries = self._load()
        looked_up_at = result.looked_up_at.timestamp() if result.looked_up_at else self._clock()
        entries[result.code] = {
            "status": result.status.value,
            "product": result.product.model_dump() if result.product else None,
            "looked_up_at": looked_up_at,
        }
        if tidied:
            entries[result.code]["tidied"] = True
        self._cache_file.parent.mkdir(parents=True, exist_ok=True)
        tmp = self._cache_file.with_suffix(".tmp")
        tmp.write_text(json.dumps({"version": CACHE_VERSION, "entries": entries}, indent=1), encoding="utf-8")
        os.replace(tmp, self._cache_file)

    # --- UPCitemdb ----------------------------------------------------------

    async def _ask_upcitemdb(self, code: str) -> LookupResult:
        try:
            async with httpx.AsyncClient(transport=self._transport, timeout=REQUEST_TIMEOUT_SECONDS) as client:
                response = await client.get(UPCITEMDB_TRIAL_URL, params={"upc": code})
            body = response.json()
        except (httpx.HTTPError, ValueError) as e:
            logger.warning(f"Barcode lookup for {code} failed: {e}")
            return LookupResult(code=code, status=LookupStatus.ERROR)

        reply_code = body.get("code") if isinstance(body, dict) else None
        logger.info(
            f"UPCitemdb lookup {code}: {response.status_code} {reply_code}, "
            f"{response.headers.get('X-RateLimit-Remaining')} lookups left today"
        )
        now = datetime.fromtimestamp(self._clock(), UTC)

        if response.status_code == 429 and reply_code == "EXCEED_LIMIT":
            return LookupResult(code=code, status=LookupStatus.LIMIT_REACHED)
        if response.status_code == 404 and reply_code == "NOT_FOUND":
            return LookupResult(code=code, status=LookupStatus.MISS, looked_up_at=now)
        if response.status_code != 200 or reply_code != "OK":
            logger.warning(f"Barcode lookup for {code} failed: {response.status_code} {reply_code}")
            return LookupResult(code=code, status=LookupStatus.ERROR)

        product = _product(body.get("items") or [])
        if product is None:
            return LookupResult(code=code, status=LookupStatus.MISS, looked_up_at=now)
        return LookupResult(code=code, status=LookupStatus.HIT, product=product, looked_up_at=now)


def _product(items: list[dict[str, Any]]) -> Product | None:
    """The first item of a UPCitemdb reply as a ``Product``; ``None`` without a title."""
    if not items:
        return None
    item = items[0]
    title = (item.get("title") or "").strip()
    if not title:
        return None
    images = [url for url in item.get("images") or [] if isinstance(url, str) and url.strip()]
    return Product(
        title=title,
        brand=(item.get("brand") or "").strip() or None,
        image_url=images[0].strip() if images else None,
        category=(item.get("category") or "").strip() or None,
        model=(item.get("model") or "").strip() or None,
        description=(item.get("description") or "").strip() or None,
    )
