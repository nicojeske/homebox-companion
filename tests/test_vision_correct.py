"""``POST /api/tools/vision/correct``: the card's photos and fields go to the corrector, and the
answer carries ``suggested_tags``. The AI call is faked at ``llm_correct_item``."""

from __future__ import annotations

import json
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from homebox_companion.tools.vision import corrector
from homebox_companion.tools.vision.models import DetectedItem

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32


def _app(monkeypatch: Any, items: list[DetectedItem]) -> tuple[TestClient, list[dict[str, Any]]]:
    from server.api.tools import vision as vision_module
    from server.dependencies import VisionContext, get_vision_context, require_llm_configured

    calls: list[dict[str, Any]] = []

    async def fake_correct(**kwargs: Any) -> list[DetectedItem]:
        calls.append(kwargs)
        return items

    monkeypatch.setattr(vision_module, "llm_correct_item", fake_correct)
    app = FastAPI()
    app.include_router(vision_module.router, prefix="/api/tools/vision")
    app.dependency_overrides[require_llm_configured] = lambda: "key"
    app.dependency_overrides[get_vision_context] = lambda: VisionContext(
        token="t", tags=[], field_preferences=None, output_language=None, default_tag_id=None, custom_fields=[]
    )
    return TestClient(app), calls


def test_correct_sends_every_photo_and_returns_suggested_tags(monkeypatch: Any) -> None:
    client, calls = _app(monkeypatch, [DetectedItem(name="Socket", suggestedTags=["Sockets"])])
    files = [("image", ("a.png", PNG, "image/png")), ("additional_images", ("b.png", PNG, "image/png"))]
    files.append(("additional_images", ("c.png", PNG, "image/png")))

    response = client.post(
        "/api/tools/vision/correct",
        files=files,
        data={"current_item": json.dumps({"name": "Tool"}), "correction_instructions": "it's a 10 mm socket"},
    )

    assert response.status_code == 200, response.text
    assert response.json()["items"][0]["suggested_tags"] == ["Sockets"]
    assert len(calls[0]["additional_image_data_uris"]) == 2
    assert calls[0]["image_data_uri"].startswith("data:")


def test_correct_with_one_image_still_works(monkeypatch: Any) -> None:
    client, calls = _app(monkeypatch, [DetectedItem(name="A"), DetectedItem(name="B")])

    response = client.post(
        "/api/tools/vision/correct",
        files=[("image", ("a.png", PNG, "image/png"))],
        data={"current_item": "{}", "correction_instructions": "two things"},
    )

    assert [i["name"] for i in response.json()["items"]] == ["A", "B"]
    assert calls[0]["additional_image_data_uris"] == []


@pytest.mark.asyncio
async def test_corrector_sends_all_photos_and_the_card_fields(monkeypatch: Any) -> None:
    sent: dict[str, Any] = {}

    async def fake_completion(**kwargs: Any) -> dict[str, Any]:
        sent.update(kwargs)
        return {"items": [{"name": "Socket", "quantity": 1}]}

    monkeypatch.setattr(corrector, "vision_completion", fake_completion)

    items = await corrector.correct_item(
        image_data_uri="data:1",
        additional_image_data_uris=["data:2", "data:3"],
        current_item={"name": "Tool", "quantity": 2, "description": "grey", "model_number": "X1", "serial_number": ""},
        correction_instructions="it's a 10 mm socket",
    )

    assert [i.name for i in items] == ["Socket"]
    assert sent["image_data_uris"] == ["data:1", "data:2", "data:3"]
    assert "description: grey" in sent["user_prompt"]
    assert "model: X1" in sent["user_prompt"]
    assert "serial" not in sent["user_prompt"]


def test_correct_passes_single_item(monkeypatch: Any) -> None:
    client, calls = _app(monkeypatch, [DetectedItem(name="Socket set")])

    client.post(
        "/api/tools/vision/correct",
        files=[("image", ("a.png", PNG, "image/png"))],
        data={"current_item": "{}", "correction_instructions": "two sockets", "single_item": "true"},
    )
    client.post(
        "/api/tools/vision/correct",
        files=[("image", ("a.png", PNG, "image/png"))],
        data={"current_item": "{}", "correction_instructions": "two sockets"},
    )

    assert [c["single_item"] for c in calls] == [True, False]


@pytest.mark.asyncio
async def test_corrector_single_item_never_asks_for_a_split(monkeypatch: Any) -> None:
    prompts: list[str] = []

    async def fake_completion(**kwargs: Any) -> dict[str, Any]:
        prompts.append(kwargs["system_prompt"])
        return {"items": [{"name": "Socket set", "quantity": 1}]}

    monkeypatch.setattr(corrector, "vision_completion", fake_completion)

    for single in (True, False):
        await corrector.correct_item(
            image_data_uri="data:1", current_item={"name": "Tool"}, correction_instructions="two", single_item=single
        )

    assert "return exactly one item" in prompts[0]
    assert "one item per thing" not in prompts[0]
    assert "one item per thing" in prompts[1]
