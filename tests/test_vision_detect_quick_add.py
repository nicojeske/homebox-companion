"""``POST /api/tools/vision/detect`` on the Quick-add path: one item, and no duplicate matching anywhere.

The AI call is faked at ``detect_items_from_bytes``. Detection never looks at Homebox: no
``duplicate_match`` field, with or without ``quick_add`` (the shelf scan checks duplicates on
its cards through ``POST /api/items/likely-duplicates/batch``).
"""

from __future__ import annotations

from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from homebox_companion.tools.vision.models import DetectedItem
from homebox_companion.tools.vision.prompts import build_detection_system_prompt

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32


def _app(monkeypatch: Any, items: list[DetectedItem]) -> tuple[TestClient, list[dict[str, Any]]]:
    from server.api.tools import vision as vision_module
    from server.dependencies import VisionContext, get_vision_context, require_llm_configured

    calls: list[dict[str, Any]] = []

    async def fake_detect(**kwargs: Any) -> list[DetectedItem]:
        calls.append(kwargs)
        return items

    monkeypatch.setattr(vision_module, "detect_items_from_bytes", fake_detect)
    app = FastAPI()
    app.include_router(vision_module.router, prefix="/api/tools/vision")
    app.dependency_overrides[require_llm_configured] = lambda: "key"
    app.dependency_overrides[get_vision_context] = lambda: VisionContext(
        token="t", tags=[], field_preferences=None, output_language=None, default_tag_id=None, custom_fields=[]
    )
    return TestClient(app), calls


TWO = [
    DetectedItem(name="Fineliner", serialNumber="SN-1"),
    DetectedItem(name="Marker", serialNumber="SN-2"),
]


def _post(client: TestClient, **data: str) -> dict[str, Any]:
    files = [("image", ("a.png", PNG, "image/png")), ("additional_images", ("b.png", PNG, "image/png"))]
    response = client.post("/api/tools/vision/detect", files=files, data=data)
    assert response.status_code == 200, response.text
    return response.json()


def test_quick_add_returns_exactly_one_item(monkeypatch: Any) -> None:
    client, calls = _app(monkeypatch, list(TWO))

    body = _post(client, quick_add="true", extra_instructions="Looked up: Stabilo")

    assert [item["name"] for item in body["items"]] == ["Fineliner"]
    assert "duplicate_match" not in body["items"][0]
    assert body["compressed_images"] == []
    assert calls[0]["single_item"] is True
    assert calls[0]["extra_instructions"] == "Looked up: Stabilo"
    assert len(calls[0]["additional_images"]) == 1


def test_quick_add_with_no_item_found_is_an_empty_answer(monkeypatch: Any) -> None:
    client, _ = _app(monkeypatch, [])

    assert _post(client, quick_add="true")["items"] == []


def test_detection_returns_every_item_with_no_duplicate_match(monkeypatch: Any) -> None:
    client, _ = _app(monkeypatch, list(TWO))

    body = _post(client, single_item="false")

    assert len(body["items"]) == 2
    assert all("duplicate_match" not in item for item in body["items"])
    assert len(body["compressed_images"]) == 2


def test_compress_images_false_returns_every_item_and_no_compressed_copies(monkeypatch: Any) -> None:
    client, calls = _app(monkeypatch, list(TWO))

    body = _post(client, single_item="false", compress_images="false")

    assert len(body["items"]) == 2
    assert body["compressed_images"] == []
    assert calls[0]["single_item"] is False


def test_several_things_on_one_photo_keep_their_boxes(monkeypatch: Any) -> None:
    items = [DetectedItem(name="Saw", box=[0.1, 0.2, 0.5, 0.6])]
    client, _ = _app(monkeypatch, items)
    one_photo: dict[str, Any] = {"files": [("image", ("a.png", PNG, "image/png"))]}

    several = client.post("/api/tools/vision/detect", data={"compress_images": "false"}, **one_photo)
    single = client.post("/api/tools/vision/detect", data={"single_item": "true"}, **one_photo)

    assert several.json()["items"][0]["box"] == [0.1, 0.2, 0.5, 0.6]
    assert single.json()["items"][0]["box"] is None
    # More than one photo: the box can't say which one it means.
    assert _post(client)["items"][0]["box"] is None


@pytest.mark.parametrize(
    "box",
    [None, "left", [0.1, 0.2, 0.5], [10, 20, 500, 600], [0.5, 0.2, 0.1, 0.6], [0, 0, 1, 1], [0.1, 0.1, 0.11, 0.5]],
)
def test_an_implausible_box_is_dropped_and_the_item_stays(box: Any) -> None:
    assert DetectedItem.model_validate({"name": "Saw", "box": box}).box is None


def test_the_box_is_asked_for_only_with_several_things() -> None:
    assert "box:" in build_detection_system_prompt(single_item=False)
    assert "box:" not in build_detection_system_prompt(single_item=True)
