"""What a person reads when something fails (#213 G3, A6): one plain sentence, the field named,
a long name shortened."""

from __future__ import annotations

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from homebox_companion import HomeboxAuthError, HomeboxClient
from homebox_companion.core.exceptions import HomeboxAPIError, HomeboxForbiddenError
from homebox_companion.core.messages import plain_reason, short_name
from server.error_handlers import register_plain_error_handlers, validation_sentence
from server.schemas.quick_add import QuickAddRequest
from tests.test_item_quick_add import DRAFT, _make, _Stub


def _response(status: int) -> httpx.Response:
    request = httpx.Request("PUT", "http://homebox/api/v1/entities/abc")
    return httpx.Response(status, json={"error": "Unknown Error"}, request=request)


@pytest.mark.parametrize(
    ("status", "kind", "sentence"),
    [
        (500, HomeboxAPIError, "Homebox failed to do that. Try again"),
        (404, HomeboxAPIError, "Homebox no longer has that"),
        (400, HomeboxAPIError, "Homebox refused that"),
        (403, HomeboxForbiddenError, "Homebox refused that: you don't have access"),
        (401, HomeboxAuthError, "Your session expired. Sign in again"),
    ],
)
def test_a_homebox_status_becomes_a_sentence_without_the_technical_detail(status, kind, sentence) -> None:
    with pytest.raises(kind) as raised:
        HomeboxClient._ensure_success(_response(status), "Update item")

    assert raised.value.user_message == sentence
    assert plain_reason(raised.value) == sentence


def test_a_failed_connection_and_a_timeout_have_their_own_sentence() -> None:
    assert plain_reason(httpx.ConnectError("[Errno 111] refused")) == "Can't reach Homebox"
    assert plain_reason(httpx.ReadTimeout("read timed out")) == "Homebox took too long to answer"


def test_routes_answer_one_sentence_for_what_nobody_caught() -> None:
    app = FastAPI()
    register_plain_error_handlers(app)

    @app.get("/refused")
    async def refused() -> None:
        raise httpx.ConnectError("[Errno 111] Connection refused")

    @app.get("/broken")
    async def broken() -> None:
        raise KeyError("assetId")

    client = TestClient(app, raise_server_exceptions=False)

    assert client.get("/refused").json() == {"detail": "Can't reach Homebox"}
    assert client.get("/broken").json() == {"detail": "Something went wrong on the server"}


@pytest.mark.parametrize(
    ("key", "value", "sentence"),
    [
        ("modelNumber", "m" * 256, "Model is too long (255 characters at most)"),
        ("manufacturer", "ü" * 128, "Manufacturer is too long (255 characters at most)"),
        ("serialNumber", "s" * 256, "Serial is too long (255 characters at most)"),
        ("purchaseFrom", "p" * 256, "Purchased from is too long (255 characters at most)"),
        ("notes", "n" * 1001, "Notes is too long (1000 characters at most)"),
        ("description", "d" * 1001, "Description is too long (1000 characters at most)"),
        ("name", "n" * 256, "Name is too long (255 characters at most)"),
    ],
)
def test_a_field_over_homeboxs_limit_is_refused_by_name_before_any_write(key, value, sentence) -> None:
    with pytest.raises(ValueError) as raised:
        QuickAddRequest.model_validate({**DRAFT, key: value})

    assert validation_sentence(raised.value.errors()) == sentence  # ty: ignore[unresolved-attribute]


def test_an_ai_custom_field_value_is_cut_to_what_homebox_takes() -> None:
    stub = _Stub()

    body = {**DRAFT, "assetId": None, "customFields": {"Colour": "r" * 600}}
    response = _make(stub).post("/items/quick-add", json=body)

    assert response.status_code == 200, response.text
    [colour] = [f for f in stub.items["new-1"]["fields"] if f["name"] == "Colour"]
    assert len(colour["textValue"]) == 500


def test_a_failed_save_repeats_only_the_start_of_a_long_name() -> None:
    stub = _Stub(fail_update_of="new-1")

    response = _make(stub).post("/items/quick-add", json={**DRAFT, "assetId": None, "name": "x" * 255})

    assert response.status_code == 502
    assert f"Could not save '{short_name('x' * 255)}'" in response.json()["detail"]
    assert len(response.json()["detail"]) < 120
