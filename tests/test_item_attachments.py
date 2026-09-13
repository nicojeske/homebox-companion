"""Tests for attachment mutation endpoints (M2 Step 3): set-primary and delete.

The exact Homebox body/status shapes were confirmed live (tests/test_items_live.py)
before these routes were implemented: PUT requires the full {title, type, primary}
body (a partial body 500s), and DELETE returns 204 with no body.
"""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any

from fastapi import FastAPI
from fastapi.testclient import TestClient

LARGE_ASSET = Path(__file__).parent / "assets" / "single_item_single_image.jpg"


class _StubHomeboxClient:
    """Minimal stand-in for HomeboxClient recording attachment mutation calls."""

    def __init__(
        self,
        item: dict[str, Any] | None = None,
        delete_error: Exception | None = None,
        attachment_content: bytes | None = None,
        attachment_content_type: str = "image/jpeg",
        get_attachment_error: Exception | None = None,
    ) -> None:
        self.item = item or {"id": "item-1", "attachments": []}
        self.delete_error = delete_error
        self.attachment_content = attachment_content
        self.attachment_content_type = attachment_content_type
        self.get_attachment_error = get_attachment_error
        self.update_attachment_calls: list[dict[str, Any]] = []
        self.delete_attachment_calls: list[tuple[str, str]] = []
        self.get_attachment_calls: list[tuple[str, str]] = []

    async def get_item(self, token: str, item_id: str) -> dict[str, Any]:
        return self.item

    async def get_attachment(self, token: str, item_id: str, attachment_id: str) -> tuple[bytes, str]:
        self.get_attachment_calls.append((item_id, attachment_id))
        if self.get_attachment_error is not None:
            raise self.get_attachment_error
        assert self.attachment_content is not None, "test must set attachment_content"
        return self.attachment_content, self.attachment_content_type

    async def update_attachment(
        self,
        token: str,
        item_id: str,
        attachment_id: str,
        *,
        title: str,
        primary: bool,
        attachment_type: str = "photo",
    ) -> dict[str, Any]:
        call = {
            "item_id": item_id,
            "attachment_id": attachment_id,
            "title": title,
            "primary": primary,
            "attachment_type": attachment_type,
        }
        self.update_attachment_calls.append(call)
        return {**self.item, "attachments": [{"id": attachment_id, "title": title, "primary": primary}]}

    async def delete_attachment(self, token: str, item_id: str, attachment_id: str) -> None:
        self.delete_attachment_calls.append((item_id, attachment_id))
        if self.delete_error is not None:
            raise self.delete_error


def _make_client(stub: _StubHomeboxClient) -> TestClient:
    from server.api import items as items_module
    from server.dependencies import get_client, get_token

    app = FastAPI()
    app.include_router(items_module.router)
    app.dependency_overrides[get_client] = lambda: stub
    app.dependency_overrides[get_token] = lambda: "fake-token"
    return TestClient(app)


ITEM_WITH_ATTACHMENT: dict[str, Any] = {
    "id": "item-1",
    "attachments": [{"id": "att-1", "title": "photo.jpg", "type": "photo", "primary": False}],
}


def test_set_primary_forwards_title_and_type() -> None:
    """The route must send the full {title, type, primary} body — Homebox 500s on a
    partial body (confirmed live)."""
    stub = _StubHomeboxClient(ITEM_WITH_ATTACHMENT)
    client = _make_client(stub)

    response = client.put("/items/item-1/attachments/att-1", json={"primary": True})

    assert response.status_code == 200
    call = stub.update_attachment_calls[0]
    assert call == {
        "item_id": "item-1",
        "attachment_id": "att-1",
        "title": "photo.jpg",  # filled in from the attachment's current title
        "primary": True,
        "attachment_type": "photo",
    }


def test_set_primary_uses_provided_title_when_given() -> None:
    stub = _StubHomeboxClient(ITEM_WITH_ATTACHMENT)
    client = _make_client(stub)

    response = client.put("/items/item-1/attachments/att-1", json={"primary": True, "title": "renamed.jpg"})

    assert response.status_code == 200
    assert stub.update_attachment_calls[0]["title"] == "renamed.jpg"


def test_set_primary_404s_for_unknown_attachment() -> None:
    stub = _StubHomeboxClient(ITEM_WITH_ATTACHMENT)
    client = _make_client(stub)

    response = client.put("/items/item-1/attachments/does-not-exist", json={"primary": True})

    assert response.status_code == 404
    assert stub.update_attachment_calls == []


def test_delete_attachment_forwards_and_returns_200() -> None:
    stub = _StubHomeboxClient(ITEM_WITH_ATTACHMENT)
    client = _make_client(stub)

    response = client.delete("/items/item-1/attachments/att-1")

    assert response.status_code == 200
    assert stub.delete_attachment_calls == [("item-1", "att-1")]


def test_delete_attachment_maps_not_found_to_404() -> None:
    stub = _StubHomeboxClient(ITEM_WITH_ATTACHMENT, delete_error=FileNotFoundError("gone"))
    client = _make_client(stub)

    response = client.delete("/items/item-1/attachments/att-1")

    assert response.status_code == 404


# ---------------------------------------------------------------------------
# GET /items/{item_id}/attachments/{attachment_id} — caching and downscaling
# ---------------------------------------------------------------------------


def _reset_attachment_cache() -> None:
    from homebox_companion.core.blob_cache import attachment_cache

    attachment_cache.reset()


def test_get_attachment_sets_cache_headers() -> None:
    _reset_attachment_cache()
    stub = _StubHomeboxClient(attachment_content=LARGE_ASSET.read_bytes())
    client = _make_client(stub)

    response = client.get("/items/item-1/attachments/att-1")

    assert response.status_code == 200
    assert response.headers["cache-control"] == "private, max-age=604800, immutable"
    assert response.headers["etag"] == '"item-1:att-1:orig"'


def test_get_attachment_if_none_match_returns_304_without_hitting_client() -> None:
    _reset_attachment_cache()
    stub = _StubHomeboxClient(attachment_content=LARGE_ASSET.read_bytes())
    client = _make_client(stub)

    first = client.get("/items/item-1/attachments/att-1")
    etag = first.headers["etag"]

    second = client.get("/items/item-1/attachments/att-1", headers={"If-None-Match": etag})

    assert second.status_code == 304
    assert second.content == b""
    # The 304 short-circuits before the upstream call; only the first request hit it.
    assert stub.get_attachment_calls == [("item-1", "att-1")]


def test_get_attachment_downscales_and_uses_distinct_etag() -> None:
    _reset_attachment_cache()
    original = LARGE_ASSET.read_bytes()
    stub = _StubHomeboxClient(attachment_content=original)
    client = _make_client(stub)

    full = client.get("/items/item-1/attachments/att-1")
    small = client.get("/items/item-1/attachments/att-1?w=256")

    assert small.status_code == 200
    assert len(small.content) < len(full.content)
    assert small.headers["etag"] != full.headers["etag"]
    assert small.headers["etag"] == '"item-1:att-1:256"'


def test_get_attachment_rejects_unlisted_width() -> None:
    _reset_attachment_cache()
    stub = _StubHomeboxClient(attachment_content=LARGE_ASSET.read_bytes())
    client = _make_client(stub)

    response = client.get("/items/item-1/attachments/att-1?w=999")

    assert response.status_code == 400
    assert stub.get_attachment_calls == []


def test_get_attachment_maps_not_found_to_404() -> None:
    _reset_attachment_cache()
    stub = _StubHomeboxClient(get_attachment_error=FileNotFoundError("gone"))
    client = _make_client(stub)

    response = client.get("/items/item-1/attachments/att-1")

    assert response.status_code == 404


def test_get_attachment_dedupes_concurrent_requests() -> None:
    """Concurrent requests for the same attachment should hit the upstream client once."""
    _reset_attachment_cache()
    from homebox_companion.core.blob_cache import attachment_cache

    call_count = 0

    async def loader() -> tuple[bytes, str]:
        nonlocal call_count
        call_count += 1
        await asyncio.sleep(0.01)
        return b"stub-bytes", "image/jpeg"

    async def run() -> None:
        results = await asyncio.gather(*(attachment_cache.get_or_load("shared-key", loader) for _ in range(10)))
        assert all(r == (b"stub-bytes", "image/jpeg") for r in results)

    asyncio.run(run())

    assert call_count == 1
