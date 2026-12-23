"""Tests for POST /items/{id}/fill-from-photos (spec #40, Suggest from photos)."""

from __future__ import annotations

import io
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from PIL import Image

from homebox_companion.tools.vision.models import DetectedItem
from server.dependencies import VisionContext, get_client, get_vision_context, require_llm_configured
from server.services import photo_fill


def _jpeg() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (8, 8), "red").save(buf, "JPEG")
    return buf.getvalue()


def _photo(photo_id: str, *, primary: bool = False) -> dict[str, Any]:
    return {"id": photo_id, "type": "photo", "primary": primary, "title": photo_id, "mimeType": "image/jpeg"}


BARE_ITEM: dict[str, Any] = {
    "id": "item-1",
    "name": "Cordless drill",
    "description": "",
    "manufacturer": "",
    "modelNumber": "",
    "serialNumber": "",
    "purchasePrice": 0,
    "purchaseFrom": "",
    "notes": "",
    "tags": [],
    "fields": [],
    "attachments": [_photo("p1", primary=True)],
}


class _Client:
    def __init__(self, item: dict[str, Any]) -> None:
        self.item = item
        self.fetched: list[str] = []
        self.writes = 0

    async def get_item(self, token: str, item_id: str) -> dict[str, Any]:
        return self.item

    async def get_attachment(self, token: str, item_id: str, attachment_id: str) -> tuple[bytes, str]:
        self.fetched.append(attachment_id)
        return _jpeg(), "image/jpeg"

    async def update_item(self, *args: Any, **kwargs: Any) -> None:
        self.writes += 1


ANALYSIS = DetectedItem(
    name="Drill",
    description="Blue drill",
    manufacturer="Bosch",
    modelNumber="GSR 12",
    serialNumber="SN1",
    purchasePrice=59.9,
    purchaseFrom="Hardware store",
    notes="Two batteries",
    tagIds=["t-tools"],
    suggestedTags=["Power Tools", "power tools"],
)


def _make(item: dict[str, Any], monkeypatch: pytest.MonkeyPatch, analysis: DetectedItem = ANALYSIS):
    from server.api import item_fill

    calls: list[dict[str, Any]] = []

    async def fake_analyze(**kwargs: Any) -> DetectedItem:
        calls.append(kwargs)
        return analysis

    monkeypatch.setattr(photo_fill, "analyze_item_details_from_images", fake_analyze)
    client = _Client(item)
    ctx = VisionContext(
        token="t",
        tags=[{"id": "t-tools", "name": "Tools"}, {"id": "t-def", "name": "Inbox"}],
        field_preferences={"description": "Be brief"},
        output_language="German",
        default_tag_id="t-def",
        custom_fields=[],
    )
    app = FastAPI()
    app.include_router(item_fill.router)
    app.dependency_overrides[get_client] = lambda: client
    app.dependency_overrides[get_vision_context] = lambda: ctx
    app.dependency_overrides[require_llm_configured] = lambda: "key"
    return TestClient(app), client, calls


def test_offers_a_value_for_every_empty_field_and_never_writes(monkeypatch: pytest.MonkeyPatch) -> None:
    http, client, calls = _make(BARE_ITEM, monkeypatch)

    response = http.post("/items/item-1/fill-from-photos")

    assert response.status_code == 200
    body = response.json()
    assert body["photoCount"] == 1
    assert body["suggestions"] == {
        "description": "Blue drill",
        "manufacturer": "Bosch",
        "modelNumber": "GSR 12",
        "serialNumber": "SN1",
        "purchasePrice": 59.9,
        "purchaseFrom": "Hardware store",
        "notes": "Two batteries",
        "tags": ["Tools", "Power Tools"],  # existing Tag first, new names deduped case-insensitively
    }
    assert client.writes == 0
    # The configured model's context applies.
    assert calls[0]["field_preferences"] == {"description": "Be brief"}
    assert calls[0]["output_language"] == "German"


def test_only_empty_fields_get_values(monkeypatch: pytest.MonkeyPatch) -> None:
    item = {**BARE_ITEM, "manufacturer": "Makita", "notes": "keep", "purchasePrice": 12, "tags": [{"id": "x"}]}
    http, _, _ = _make(item, monkeypatch)

    suggestions = http.post("/items/item-1/fill-from-photos").json()["suggestions"]

    assert suggestions["manufacturer"] is None
    assert suggestions["notes"] is None
    assert suggestions["purchasePrice"] is None
    assert suggestions["tags"] == []
    assert suggestions["description"] == "Blue drill"


def test_whitespace_only_counts_as_empty(monkeypatch: pytest.MonkeyPatch) -> None:
    http, _, _ = _make({**BARE_ITEM, "description": "  \n"}, monkeypatch)
    assert http.post("/items/item-1/fill-from-photos").json()["suggestions"]["description"] == "Blue drill"


def test_nothing_new_found(monkeypatch: pytest.MonkeyPatch) -> None:
    http, _, _ = _make(BARE_ITEM, monkeypatch, DetectedItem(name="Drill"))
    suggestions = http.post("/items/item-1/fill-from-photos").json()["suggestions"]
    assert all(value in (None, []) for value in suggestions.values())


def test_sends_at_most_four_photos_primary_first(monkeypatch: pytest.MonkeyPatch) -> None:
    photos = [_photo("a"), _photo("b"), _photo("c", primary=True), _photo("d"), _photo("e")]
    pdf = {"id": "doc", "type": "attachment", "primary": False}
    http, client, calls = _make({**BARE_ITEM, "attachments": [pdf, *photos]}, monkeypatch)

    body = http.post("/items/item-1/fill-from-photos").json()

    assert body["photoCount"] == 4
    assert client.fetched == ["c", "a", "b", "d"]
    assert len(calls[0]["image_data_uris"]) == 4
    assert calls[0]["image_data_uris"][0].startswith("data:image/jpeg;base64,")


def test_no_photos_or_nothing_empty_skips_the_model(monkeypatch: pytest.MonkeyPatch) -> None:
    http, client, calls = _make({**BARE_ITEM, "attachments": []}, monkeypatch)
    assert http.post("/items/item-1/fill-from-photos").json()["photoCount"] == 0

    full = {**BARE_ITEM, "description": "d", "manufacturer": "m", "modelNumber": "x", "serialNumber": "s"}
    full |= {"purchasePrice": 1, "purchaseFrom": "f", "notes": "n", "tags": [{"id": "t"}]}
    http, client, calls2 = _make(full, monkeypatch)
    assert http.post("/items/item-1/fill-from-photos").status_code == 200
    assert calls == calls2 == [] and client.fetched == []


def test_unconfigured_llm_is_refused() -> None:
    from server.app import create_app

    # The real app: its handler turns the domain error into the answer.
    app = create_app()
    app.dependency_overrides[get_client] = lambda: _Client(BARE_ITEM)
    app.dependency_overrides[get_vision_context] = lambda: None
    response = TestClient(app).post("/api/items/item-1/fill-from-photos")
    assert response.status_code == 500
    assert "API key" in response.json()["detail"]


# --- Photo fix: ?mode=replace (spec #45) ---

FILLED_ITEM: dict[str, Any] = {
    **BARE_ITEM,
    "name": "Cordless drill",
    "description": "Old text",
    "manufacturer": "Makita",
    "modelNumber": "GSR 12",
    "tags": [{"id": "x"}],
}


def test_replace_mode_returns_replacements_where_the_ai_differs_and_never_writes(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    http, client, _ = _make(FILLED_ITEM, monkeypatch)

    body = http.post("/items/item-1/fill-from-photos?mode=replace").json()

    assert body["replacements"] == {
        "name": "Drill",
        "manufacturer": "Bosch",
        "modelNumber": None,  # "GSR 12" is the same as the item's
        "description": "Blue drill",
    }
    # Empty-field values still come back, in the same call.
    assert body["suggestions"]["serialNumber"] == "SN1"
    assert body["suggestions"]["manufacturer"] is None  # filled, so not an empty-field value
    assert client.writes == 0


def test_replace_mode_ignores_case_and_spaces(monkeypatch: pytest.MonkeyPatch) -> None:
    item = {
        **FILLED_ITEM,
        "name": " drill ",
        "manufacturer": "BOSCH",
        "modelNumber": "gsr12",
        "description": "blue  Drill",
    }
    http, _, _ = _make(item, monkeypatch)

    replacements = http.post("/items/item-1/fill-from-photos?mode=replace").json()["replacements"]

    assert replacements == {"name": None, "manufacturer": None, "modelNumber": None, "description": None}


def test_replace_mode_runs_even_when_no_field_is_empty(monkeypatch: pytest.MonkeyPatch) -> None:
    full = {**FILLED_ITEM, "serialNumber": "s", "purchasePrice": 1, "purchaseFrom": "f", "notes": "n"}
    http, _, calls = _make(full, monkeypatch)

    body = http.post("/items/item-1/fill-from-photos?mode=replace").json()

    assert len(calls) == 1
    assert body["replacements"]["name"] == "Drill"


def test_default_mode_has_no_replacements(monkeypatch: pytest.MonkeyPatch) -> None:
    http, _, _ = _make(FILLED_ITEM, monkeypatch)
    body = http.post("/items/item-1/fill-from-photos").json()
    assert set(body["replacements"].values()) == {None}


def test_replace_mode_without_photos_skips_the_model(monkeypatch: pytest.MonkeyPatch) -> None:
    http, _, calls = _make({**FILLED_ITEM, "attachments": []}, monkeypatch)
    body = http.post("/items/item-1/fill-from-photos?mode=replace").json()
    assert body["photoCount"] == 0 and calls == []
