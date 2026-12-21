"""``POST /api/items/likely-duplicates`` (spec #42, ticket #107), against an index built from
``FakeHomebox`` (tests/search_fakes.py)."""

from __future__ import annotations

from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from search_fakes import FakeHomebox

from homebox_companion.search import SearchIndex


async def _client(homebox: FakeHomebox) -> TestClient:
    from server.api import duplicates
    from server.dependencies import get_client, get_search_index, get_token

    index = SearchIndex("group-1")
    await index.refresh(homebox, "token")
    app = FastAPI()
    app.include_router(duplicates.router)
    app.dependency_overrides[get_client] = lambda: homebox
    app.dependency_overrides[get_token] = lambda: "fake-token"
    app.dependency_overrides[get_search_index] = lambda: index
    return TestClient(app)


def _homebox() -> FakeHomebox:
    homebox = FakeHomebox()
    homebox.add_location("loc-garage", "Garage")
    homebox.add_location("loc-shelf", "Shelf A", parent="loc-garage")
    homebox.add_item(
        "gone",
        "Bosch Drill",
        parent="loc-shelf",
        archived=True,
        assetId="000-007",
        image_id="att-7",
        fields={"Gone reason": "Sold", "Gone date": "2026-11-02", "Barcode": "4006381333931"},
    )
    homebox.add_item(
        "lent",
        "Akkuschrauber",
        parent="loc-garage",
        serialNumber="AB-12 34",
        fields={"Lent to": "Jonas", "Due back": "2026-12-01"},
    )
    homebox.add_item("bits", "Bosch drill bits", parent="loc-shelf")
    return homebox


def _post(http: TestClient, body: dict[str, Any]) -> list[dict[str, Any]]:
    response = http.post("/items/likely-duplicates", json=body, headers={"X-Local-Date": "2026-12-21"})
    assert response.status_code == 200, response.text
    return response.json()["candidates"]


@pytest.mark.asyncio
async def test_candidates_carry_photo_path_asset_id_state_and_reasons() -> None:
    http = await _client(_homebox())

    candidates = _post(http, {"name": "Bosch drill", "serial": "ab1234", "barcode": "4006381333931"})

    assert candidates == [
        {
            "id": "gone",
            "name": "Bosch Drill",
            "assetId": "000-007",
            "thumbnailId": "att-7",
            "path": [{"id": "loc-garage", "name": "Garage"}, {"id": "loc-shelf", "name": "Shelf A"}],
            "state": {
                "status": "gone",
                "loan": None,
                "gone": {"reason": "Sold", "date": "2026-11-02", "buyer": None, "price": None},
            },
            "reasons": ["barcode", "name"],
        },
        {
            "id": "lent",
            "name": "Akkuschrauber",
            "assetId": None,
            "thumbnailId": None,
            "path": [{"id": "loc-garage", "name": "Garage"}],
            "state": {
                "status": "lent",
                "loan": {
                    "lentTo": "Jonas",
                    "lentSince": None,
                    "dueBack": "2026-12-01",
                    "overdue": True,
                    "dueToday": False,
                    "daysOverdue": 20,
                },
                "gone": None,
            },
            "reasons": ["serial"],
        },
    ]


@pytest.mark.asyncio
async def test_a_typed_barcode_is_normalised_and_nothing_found_is_empty() -> None:
    http = await _client(_homebox())

    assert [c["id"] for c in _post(http, {"barcode": " 4006381333931 "})] == ["gone"]
    assert _post(http, {"name": "Rasenmäher"}) == []
    assert _post(http, {}) == []


@pytest.mark.asyncio
async def test_the_name_threshold_comes_from_the_setting(monkeypatch: pytest.MonkeyPatch) -> None:
    from homebox_companion.core import config

    http = await _client(_homebox())
    assert [c["id"] for c in _post(http, {"name": "Bosch drill"})] == ["gone"]

    monkeypatch.setenv("HBC_DUPLICATE_NAME_THRESHOLD", "80")
    config.get_settings.cache_clear()
    config.settings = config.get_settings()

    assert [c["id"] for c in _post(http, {"name": "Bosch drill"})] == ["gone", "bits"]
