"""The codes an AI route answers a failure with: the frontend words them (``lib/utils/aiFailure.ts``).

The provider is faked at the LiteLLM router; everything from the route's exception handler down to
``json_completion`` is real.
"""

from __future__ import annotations

from typing import Any
from unittest.mock import AsyncMock, MagicMock

import litellm
import pytest
from fastapi.testclient import TestClient

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    from server.app import create_app
    from server.dependencies import VisionContext, get_vision_context

    monkeypatch.setattr("homebox_companion.core.config.settings.llm_allow_unsafe_models", True)
    app = create_app()
    app.dependency_overrides[get_vision_context] = lambda: VisionContext(
        token="t", tags=[], field_preferences=None, output_language=None, default_tag_id=None, custom_fields=[]
    )
    return TestClient(app)


def _detect(client: TestClient) -> tuple[int, dict[str, Any]]:
    response = client.post(
        "/api/tools/vision/detect", files=[("image", ("a.png", PNG, "image/png"))], data={"quick_add": "true"}
    )
    return response.status_code, response.json()


def _provider(monkeypatch: pytest.MonkeyPatch, **acompletion: Any) -> None:
    router = MagicMock()
    router.acompletion = AsyncMock(**acompletion)
    monkeypatch.setattr("homebox_companion.ai.json_completion.get_router", lambda: router)
    monkeypatch.setattr(
        "homebox_companion.core.llm_utils.resolve_llm_credentials", lambda: MagicMock(api_key="k", model="gpt-5-mini")
    )


def test_a_provider_timeout_has_its_own_code(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    _provider(monkeypatch, side_effect=litellm.Timeout("slow", model="gpt-5-mini", llm_provider="openai"))

    status, body = _detect(client)

    assert (status, body["code"]) == (504, "LLM_TIMEOUT")


def test_any_other_provider_error_stays_unavailable(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    _provider(monkeypatch, side_effect=RuntimeError("boom"))

    status, body = _detect(client)

    assert (status, body["code"]) == (502, "LLM_UNAVAILABLE")


def test_an_answer_that_cannot_be_repaired_says_so(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    answer = MagicMock(usage=None)
    answer.choices[0].message.content = "not json"
    _provider(monkeypatch, return_value=answer)

    status, body = _detect(client)

    assert (status, body["code"]) == (502, "JSON_REPAIR_FAILED")


def test_a_missing_key_says_the_ai_is_not_set_up(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        "homebox_companion.core.llm_utils.resolve_llm_credentials", lambda: MagicMock(api_key=None, model=None)
    )

    status, body = _detect(client)

    assert (status, body["code"]) == (500, "LLM_NOT_CONFIGURED")
    assert "Settings" in body["detail"]
