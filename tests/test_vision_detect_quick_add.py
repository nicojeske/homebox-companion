"""``POST /api/tools/vision/detect`` on the Quick-add path: one item, no duplicate matching.

The AI call is faked at ``detect_items_from_bytes``; Homebox is a stub that records any
serial lookups. The onboarding path (no ``quick_add``) keeps its duplicate check.
"""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI
from fastapi.testclient import TestClient

from homebox_companion.tools.vision.models import DetectedItem

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32


class _StubClient:
    def __init__(self) -> None:
        self.serial_searches = 0

    async def list_items(self, token: str, **kwargs: Any) -> dict[str, Any]:
        self.serial_searches += 1
        return {"items": [], "page": 1, "pageSize": 100, "total": 0}


def _app(monkeypatch: Any, items: list[DetectedItem]) -> tuple[TestClient, _StubClient, list[dict[str, Any]]]:
    from server.api.tools import vision as vision_module
    from server.dependencies import VisionContext, get_vision_context, require_llm_configured

    calls: list[dict[str, Any]] = []

    async def fake_detect(**kwargs: Any) -> list[DetectedItem]:
        calls.append(kwargs)
        return items

    monkeypatch.setattr(vision_module, "detect_items_from_bytes", fake_detect)
    stub = _StubClient()
    app = FastAPI()
    app.include_router(vision_module.router, prefix="/api/tools/vision")
    monkeypatch.setattr(vision_module, "get_client", lambda: stub)
    app.dependency_overrides[require_llm_configured] = lambda: "key"
    app.dependency_overrides[get_vision_context] = lambda: VisionContext(
        token="t", tags=[], field_preferences=None, output_language=None, default_tag_id=None, custom_fields=[]
    )
    return TestClient(app), stub, calls


TWO = [
    DetectedItem(name="Fineliner", serialNumber="SN-1"),
    DetectedItem(name="Marker", serialNumber="SN-2"),
]


def _post(client: TestClient, **data: str) -> dict[str, Any]:
    files = [("image", ("a.png", PNG, "image/png")), ("additional_images", ("b.png", PNG, "image/png"))]
    response = client.post("/api/tools/vision/detect", files=files, data=data)
    assert response.status_code == 200, response.text
    return response.json()


def test_quick_add_returns_exactly_one_item_without_duplicate_matching(monkeypatch: Any) -> None:
    client, stub, calls = _app(monkeypatch, list(TWO))

    body = _post(client, quick_add="true", extra_instructions="Looked up: Stabilo")

    assert [item["name"] for item in body["items"]] == ["Fineliner"]
    assert body["items"][0]["duplicate_match"] is None
    assert stub.serial_searches == 0
    assert body["compressed_images"] == []
    assert calls[0]["single_item"] is True
    assert calls[0]["extra_instructions"] == "Looked up: Stabilo"
    assert len(calls[0]["additional_images"]) == 1


def test_quick_add_with_no_item_found_is_an_empty_answer(monkeypatch: Any) -> None:
    client, _, _ = _app(monkeypatch, [])

    assert _post(client, quick_add="true")["items"] == []


def test_the_onboarding_path_still_checks_serials_and_returns_every_item(monkeypatch: Any) -> None:
    client, stub, _ = _app(monkeypatch, list(TWO))

    body = _post(client, single_item="false")

    assert len(body["items"]) == 2
    assert stub.serial_searches > 0
    assert len(body["compressed_images"]) == 2
