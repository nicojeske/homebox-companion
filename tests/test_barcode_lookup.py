"""The product barcode lookup: a UPCitemdb proxy with a disk cache.

UPCitemdb is faked at its HTTP boundary with replies recorded from the trial endpoint
on 2026-12-21 (``tests/test_barcode_live.py`` probes the same calls live). The
limit-reached reply could not be triggered without spending the day's quota, so it is
taken from UPCitemdb's error table (429, ``"code": "EXCEED_LIMIT"``):
https://www.upcitemdb.com/wp/docs/main/development/errors/
"""

from __future__ import annotations

import asyncio
import json
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import httpx
import pytest

from server import dependencies
from server.services.barcode_lookup import BarcodeLookup, LookupStatus, Product

STABILO = "4006381333931"
UNKNOWN = "4260998877664"
DAY = 24 * 60 * 60

RATE_HEADERS = {"X-RateLimit-Limit": "100", "X-RateLimit-Remaining": "93", "X-RateLimit-Reset": "1797840557"}

# Recorded: GET /prod/trial/lookup?upc=4006381333931 (offers trimmed).
HIT_BODY: dict[str, Any] = {
    "code": "OK",
    "total": 1,
    "offset": 0,
    "items": [
        {
            "ean": "4006381333931",
            "title": "Stabilo Point 88 Fineliner Marker Pen 0.4mm 88/57 Azure 5 Pieces",
            "description": "",
            "asin": "B000KTCMBG",
            "brand": "STABILO",
            "model": "88/57",
            "color": "Gray",
            "size": "",
            "dimension": "6.6 X 0.3X 0.3 inches",
            "weight": "6.8 kg",
            "category": "Office Supplies > Office Instruments > Writing & Drawing Instruments > Pens & Pencils > Pens",
            "lowest_recorded_price": 0.77,
            "highest_recorded_price": 13.06,
            "images": ["http://www.misterart.com/static/images/skupix/1200x1600/9/s98580.jpg"],
            "offers": [],
            "elid": "322945075184",
        }
    ],
}
# Recorded: GET /prod/trial/lookup?upc=4260998877664 (a valid code nobody sells).
MISS_BODY = {"code": "OK", "total": 0, "offset": 0, "items": []}
# Recorded: an item with no brand, no image and an empty offer list (upc=2000000000008).
BARE_HIT_BODY: dict[str, Any] = {
    "code": "OK",
    "total": 1,
    "offset": 0,
    "items": [
        {
            "ean": "2000000000008",
            "title": "New Schneider Modicon Premium 38 TSXPCI 57354M FIP",
            "brand": "",
            "category": "",
            "model": "",
            "description": "  ",
            "images": [],
            "offers": [],
        }
    ],
}
# From UPCitemdb's error table.
LIMIT_BODY = {"code": "EXCEED_LIMIT", "message": "Exceed daily request limits."}
TOO_FAST_BODY = {"code": "TOO_FAST", "message": "Request exceeds burst rate limit."}


class FakeUpcItemDb:
    """UPCitemdb's trial endpoint: answers from a {upc: (status, body)} table, counting calls."""

    def __init__(self, replies: dict[str, tuple[int, dict[str, Any]]]) -> None:
        self.replies = replies
        self.calls: list[str] = []

    def handler(self, request: httpx.Request) -> httpx.Response:
        assert request.url.host == "api.upcitemdb.com"
        assert request.url.path == "/prod/trial/lookup"
        upc = request.url.params["upc"]
        self.calls.append(upc)
        status, body = self.replies[upc]
        return httpx.Response(status, json=body, headers=RATE_HEADERS)

    @property
    def transport(self) -> httpx.MockTransport:
        return httpx.MockTransport(self.handler)


class Clock:
    def __init__(self, now: float = 1_800_000_000.0) -> None:
        self.now = now

    def __call__(self) -> float:
        return self.now


@pytest.fixture
def cache_file(tmp_path: Path) -> Path:
    return tmp_path / "data" / "barcode_lookups.json"


def _lookup(cache_file: Path, upc: FakeUpcItemDb, clock: Clock | None = None) -> BarcodeLookup:
    return BarcodeLookup(cache_file, transport=upc.transport, clock=clock or Clock())


@pytest.mark.asyncio
async def test_a_hit_returns_title_brand_model_image_and_category(cache_file: Path) -> None:
    upc = FakeUpcItemDb({STABILO: (200, HIT_BODY)})

    result = await _lookup(cache_file, upc).lookup(STABILO)

    assert result.status is LookupStatus.HIT
    assert result.product == Product(
        title="Stabilo Point 88 Fineliner Marker Pen 0.4mm 88/57 Azure 5 Pieces",
        brand="STABILO",
        image_url="http://www.misterart.com/static/images/skupix/1200x1600/9/s98580.jpg",
        category="Office Supplies > Office Instruments > Writing & Drawing Instruments > Pens & Pencils > Pens",
        model="88/57",
    )
    assert result.cached is False
    assert upc.calls == [STABILO]


@pytest.mark.asyncio
async def test_a_hit_without_brand_model_description_image_or_category_leaves_them_out(cache_file: Path) -> None:
    upc = FakeUpcItemDb({"2000000000008": (200, BARE_HIT_BODY)})

    result = await _lookup(cache_file, upc).lookup("2000000000008")

    assert result.product == Product(
        title="New Schneider Modicon Premium 38 TSXPCI 57354M FIP",
        brand=None,
        image_url=None,
        category=None,
        model=None,
        description=None,
    )


@pytest.mark.asyncio
async def test_a_second_lookup_of_the_same_code_makes_no_request(cache_file: Path) -> None:
    upc = FakeUpcItemDb({STABILO: (200, HIT_BODY)})
    lookup = _lookup(cache_file, upc)

    first = await lookup.lookup(STABILO)
    second = await lookup.lookup(STABILO)

    assert upc.calls == [STABILO]
    assert second.cached is True
    assert second.product == first.product
    assert second.looked_up_at == first.looked_up_at


@pytest.mark.asyncio
async def test_hits_persist_across_restarts_and_never_expire(cache_file: Path) -> None:
    upc = FakeUpcItemDb({STABILO: (200, HIT_BODY)})
    clock = Clock()
    await _lookup(cache_file, upc, clock).lookup(STABILO)

    clock.now += 5 * 365 * DAY
    after_restart = await _lookup(cache_file, upc, clock).lookup(STABILO)

    assert upc.calls == [STABILO]
    assert after_restart.status is LookupStatus.HIT
    assert after_restart.cached is True


@pytest.mark.asyncio
async def test_a_miss_is_kept_for_30_days(cache_file: Path) -> None:
    upc = FakeUpcItemDb({UNKNOWN: (200, MISS_BODY)})
    clock = Clock()
    lookup = _lookup(cache_file, upc, clock)

    first = await lookup.lookup(UNKNOWN)
    clock.now += 30 * DAY - 1
    within = await _lookup(cache_file, upc, clock).lookup(UNKNOWN)
    clock.now += 2
    expired = await _lookup(cache_file, upc, clock).lookup(UNKNOWN)

    assert first.status is LookupStatus.MISS
    assert first.product is None
    assert within.status is LookupStatus.MISS
    assert within.cached is True
    assert expired.cached is False
    assert upc.calls == [UNKNOWN, UNKNOWN]


@pytest.mark.asyncio
async def test_not_found_reply_is_a_miss(cache_file: Path) -> None:
    # UPCitemdb's error table lists 404 NOT_FOUND for "no matched item".
    upc = FakeUpcItemDb({UNKNOWN: (404, {"code": "NOT_FOUND", "message": "No match"})})

    result = await _lookup(cache_file, upc).lookup(UNKNOWN)

    assert result.status is LookupStatus.MISS


@pytest.mark.asyncio
async def test_limit_reached_is_its_own_result_and_never_cached(cache_file: Path) -> None:
    upc = FakeUpcItemDb({STABILO: (429, LIMIT_BODY)})
    lookup = _lookup(cache_file, upc)

    first = await lookup.lookup(STABILO)
    upc.replies[STABILO] = (200, HIT_BODY)
    second = await lookup.lookup(STABILO)

    assert first.status is LookupStatus.LIMIT_REACHED
    assert first.product is None
    assert second.status is LookupStatus.HIT
    assert upc.calls == [STABILO, STABILO]


@pytest.mark.parametrize(
    ("status", "body"),
    [
        (429, TOO_FAST_BODY),
        (500, {"code": "SERVER_ERR", "message": "Our bad."}),
        (400, {"code": "INVALID_UPC", "message": "Not a valid UPC code."}),
    ],
)
@pytest.mark.asyncio
async def test_error_replies_are_errors_and_never_cached(cache_file: Path, status: int, body: dict[str, Any]) -> None:
    upc = FakeUpcItemDb({STABILO: (status, body)})
    lookup = _lookup(cache_file, upc)

    first = await lookup.lookup(STABILO)
    await lookup.lookup(STABILO)

    assert first.status is LookupStatus.ERROR
    assert upc.calls == [STABILO, STABILO]
    assert not cache_file.exists()


@pytest.mark.asyncio
async def test_an_unreachable_upcitemdb_is_an_error(cache_file: Path) -> None:
    def refuse(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("no route", request=request)

    lookup = BarcodeLookup(cache_file, transport=httpx.MockTransport(refuse), clock=Clock())

    result = await lookup.lookup(STABILO)

    assert result.status is LookupStatus.ERROR


@pytest.mark.asyncio
async def test_refresh_skips_the_cache_once_and_replaces_the_entry(cache_file: Path) -> None:
    upc = FakeUpcItemDb({UNKNOWN: (200, MISS_BODY)})
    clock = Clock()
    lookup = _lookup(cache_file, upc, clock)
    await lookup.lookup(UNKNOWN)

    upc.replies[UNKNOWN] = (200, {**HIT_BODY, "items": [{**HIT_BODY["items"][0], "ean": UNKNOWN}]})
    clock.now += DAY
    refreshed = await lookup.lookup(UNKNOWN, refresh=True)
    later = await _lookup(cache_file, upc, clock).lookup(UNKNOWN)

    assert refreshed.status is LookupStatus.HIT
    assert refreshed.cached is False
    assert later.status is LookupStatus.HIT
    assert later.cached is True
    assert later.looked_up_at == refreshed.looked_up_at
    assert upc.calls == [UNKNOWN, UNKNOWN]


@pytest.mark.asyncio
async def test_a_refresh_that_fails_keeps_the_stored_entry(cache_file: Path) -> None:
    upc = FakeUpcItemDb({STABILO: (200, HIT_BODY)})
    lookup = _lookup(cache_file, upc)
    await lookup.lookup(STABILO)

    upc.replies[STABILO] = (429, LIMIT_BODY)
    refreshed = await lookup.lookup(STABILO, refresh=True)
    plain = await lookup.lookup(STABILO)

    assert refreshed.status is LookupStatus.LIMIT_REACHED
    assert plain.status is LookupStatus.HIT
    assert plain.cached is True


@pytest.mark.asyncio
async def test_an_unreadable_cache_file_starts_empty(cache_file: Path) -> None:
    cache_file.parent.mkdir(parents=True)
    cache_file.write_text("{not json")
    upc = FakeUpcItemDb({STABILO: (200, HIT_BODY)})

    result = await _lookup(cache_file, upc).lookup(STABILO)
    after_restart = await _lookup(cache_file, upc).lookup(STABILO)

    assert result.status is LookupStatus.HIT
    assert after_restart.cached is True
    assert upc.calls == [STABILO]


@pytest.mark.asyncio
async def test_each_upcitemdb_request_is_logged_at_info_with_its_status(cache_file: Path) -> None:
    """Quota use is visible in the normal server log: one INFO line per outbound request."""
    from loguru import logger

    lines: list[str] = []
    sink = logger.add(lambda message: lines.append(message), level="INFO", format="{level} {message}")
    try:
        upc = FakeUpcItemDb({STABILO: (200, HIT_BODY)})
        lookup = _lookup(cache_file, upc)
        await lookup.lookup(STABILO)
        await lookup.lookup(STABILO)  # cached: no request, no line
    finally:
        logger.remove(sink)

    upc_lines = [line for line in lines if "UPCitemdb" in line]
    assert len(upc_lines) == 1
    assert upc_lines[0].startswith("INFO")
    assert STABILO in upc_lines[0] and "200" in upc_lines[0] and "93" in upc_lines[0]


@pytest.mark.asyncio
async def test_a_hit_carries_the_description(cache_file: Path) -> None:
    body = {"code": "OK", "items": [{**HIT_BODY["items"][0], "description": " Fineliner, 5 colours "}]}
    upc = FakeUpcItemDb({STABILO: (200, body)})

    result = await _lookup(cache_file, upc).lookup(STABILO)

    assert result.product is not None
    assert result.product.description == "Fineliner, 5 colours"


def _write_old_hit(cache_file: Path) -> None:
    """A cache file as version 1 wrote it: the product has no ``model`` or ``description`` key."""
    old = {"title": "Stabilo Point 88", "brand": "STABILO", "image_url": None, "category": None}
    entry = {"status": "hit", "product": old, "looked_up_at": 1.0}
    cache_file.parent.mkdir(parents=True, exist_ok=True)
    cache_file.write_text(json.dumps({"version": 1, "entries": {STABILO: entry}}), encoding="utf-8")


@pytest.mark.asyncio
async def test_a_hit_cached_before_model_and_description_is_asked_again_once(cache_file: Path) -> None:
    _write_old_hit(cache_file)
    upc = FakeUpcItemDb({STABILO: (200, HIT_BODY)})
    lookup = _lookup(cache_file, upc)

    first = await lookup.lookup(STABILO)
    second = await lookup.lookup(STABILO)

    assert upc.calls == [STABILO]
    assert first.cached is False and first.product and first.product.model
    assert second.cached is True and second.product and second.product.model


@pytest.mark.asyncio
async def test_an_old_hit_is_kept_when_asking_again_fails(cache_file: Path) -> None:
    _write_old_hit(cache_file)
    upc = FakeUpcItemDb({STABILO: (429, {})})

    result = await _lookup(cache_file, upc).lookup(STABILO)

    assert result.status is LookupStatus.HIT
    assert result.product and result.product.title == "Stabilo Point 88"


# --- the tidied title ---------------------------------------------------------


@pytest.mark.asyncio
async def test_a_hit_title_is_tidied_once_and_cached(cache_file: Path) -> None:
    upc = FakeUpcItemDb({STABILO: (200, HIT_BODY)})
    asked: list[str] = []

    async def tidy(product: Product) -> str:
        asked.append(product.title)
        return "Stabilo Point 88 Fineliner"

    lookup = BarcodeLookup(cache_file, transport=upc.transport, clock=Clock(), tidy=tidy)

    first = await lookup.lookup(STABILO)
    again = await lookup.lookup(STABILO)

    assert first.product and first.product.title == "Stabilo Point 88 Fineliner"
    assert again.product and again.product.title == "Stabilo Point 88 Fineliner"
    assert len(asked) == 1


@pytest.mark.asyncio
async def test_a_failing_tidy_keeps_the_raw_title_and_is_tried_again(cache_file: Path) -> None:
    upc = FakeUpcItemDb({STABILO: (200, HIT_BODY)})
    calls = 0

    async def tidy(product: Product) -> str:
        nonlocal calls
        calls += 1
        if calls == 1:
            raise RuntimeError("no model")
        return "Fineliner"

    lookup = BarcodeLookup(cache_file, transport=upc.transport, clock=Clock(), tidy=tidy)

    first = await lookup.lookup(STABILO)
    again = await lookup.lookup(STABILO)

    assert first.product and first.product.title.startswith("Stabilo Point 88 Fineliner Marker")
    assert again.product and again.product.title == "Fineliner"


@pytest.mark.asyncio
async def test_a_slow_tidy_is_given_up_on(cache_file: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    upc = FakeUpcItemDb({STABILO: (200, HIT_BODY)})
    monkeypatch.setattr("server.services.barcode_lookup.TIDY_TIMEOUT_SECONDS", 0.01)

    async def tidy(product: Product) -> str:
        await asyncio.sleep(1)
        return "too late"

    lookup = BarcodeLookup(cache_file, transport=upc.transport, clock=Clock(), tidy=tidy)

    result = await lookup.lookup(STABILO)

    assert result.product and result.product.title.startswith("Stabilo")


@pytest.mark.asyncio
async def test_without_a_model_the_title_is_not_tidied(monkeypatch: pytest.MonkeyPatch) -> None:
    called = False

    async def tidy_product_title(*_args: object, **_kwargs: object) -> str:
        nonlocal called
        called = True
        return "never"

    monkeypatch.setattr(dependencies, "tidy_product_title", tidy_product_title)
    monkeypatch.setattr(
        "homebox_companion.core.llm_utils.resolve_llm_credentials",
        lambda: SimpleNamespace(api_key=""),
    )

    assert await dependencies._tidy_lookup_title(Product(title="Stabilo Marker")) == ""
    assert not called
