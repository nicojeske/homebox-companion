"""``GET /api/search`` and ``POST /api/search/refresh`` (spec #41, ticket #96), against an index
built from ``FakeHomebox`` (tests/search_fakes.py)."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from search_fakes import FakeHomebox

from homebox_companion.search.indexes import SearchIndexes


def _app(homebox: FakeHomebox, indexes: SearchIndexes) -> TestClient:
    from server.api import search as search_module
    from server.dependencies import get_client, get_search_indexes, get_token

    app = FastAPI()
    app.include_router(search_module.router)
    app.dependency_overrides[get_client] = lambda: homebox
    app.dependency_overrides[get_token] = lambda: "fake-token"
    app.dependency_overrides[get_search_indexes] = lambda: indexes
    return TestClient(app)


def _homebox() -> FakeHomebox:
    homebox = FakeHomebox()
    homebox.add_location("loc-garage", "Garage")
    homebox.add_location("loc-shelf", "Shelf A", parent="loc-garage")
    homebox.add_tag("tag-tools", "Tools")
    homebox.add_item("kettle", "Kettle", parent="loc-garage", archived=True, fields={"Gone reason": "Lost"})
    homebox.add_item(
        "drill",
        "Drill",
        parent="loc-shelf",
        tags=("tag-tools",),
        image_id="att-1",
        assetId="000-012",
        quantity=2,
        fields={"Lent to": "Jonas", "Due back": "2026-12-01"},
    )
    return homebox


def test_a_fresh_install_builds_the_index_and_lists_recently_added_with_state_and_path(tmp_path: Path) -> None:
    homebox = _homebox()
    with _app(homebox, SearchIndexes(tmp_path)) as http:
        first = http.get("/search").json()
        assert first["status"]["indexed"] <= first["status"]["total"]

        # The build runs in the app's loop (TestClient keeps it running): poll until it is done.
        for _ in range(100):
            body = http.get("/search", headers={"X-Local-Date": "2026-12-21"}).json()
            if not body["status"]["refreshing"]:
                break

    assert body["total"] == 2
    assert (body["offset"], body["limit"]) == (0, 50)
    assert body["status"]["building"] is False
    assert (body["status"]["indexed"], body["status"]["total"]) == (2, 2)
    assert body["status"]["updated_at"]
    drill, kettle = body["hits"]
    assert drill == {
        "id": "drill",
        "name": "Drill",
        "assetId": "000-012",
        "quantity": 2,
        "thumbnailId": "att-1",
        "path": [{"id": "loc-garage", "name": "Garage"}, {"id": "loc-shelf", "name": "Shelf A"}],
        "tags": [{"id": "tag-tools", "name": "Tools"}],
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
        "createdAt": homebox.items["drill"]["createdAt"],
        "updatedAt": homebox.items["drill"]["updatedAt"],
        "matchField": None,
        "matchLabel": None,
        "snippet": [],
    }
    assert kettle["state"]["status"] == "gone"
    assert kettle["state"]["gone"]["reason"] == "Lost"
    assert homebox.calls["list_items"] == 1


def test_a_typed_query_answers_ranked_hits_with_match_line_and_did_you_mean(tmp_path: Path) -> None:
    homebox = _homebox()
    homebox.edit("drill", serialNumber="XK-22-9981")
    indexes = SearchIndexes(tmp_path)
    with _app(homebox, indexes) as http:
        for _ in range(100):
            if not http.get("/search").json()["status"]["refreshing"]:
                break

        dril = http.get("/search", params={"q": "dril"}).json()
        assert [hit["name"] for hit in dril["hits"]] == ["Drill"]
        assert dril["did_you_mean"] == "drill"
        assert (dril["hits"][0]["matchField"], dril["hits"][0]["matchLabel"]) == ("name", "Name")

        serial = http.get("/search", params={"q": "229"}).json()
        hit = serial["hits"][0]
        assert (hit["matchField"], hit["matchLabel"]) == ("serial", "Serial")
        assert hit["snippet"] == [
            {"text": "XK-", "match": False},
            {"text": "22-9", "match": True},
            {"text": "981", "match": False},
        ]
        assert serial["did_you_mean"] is None


@pytest.mark.parametrize(("offset", "limit"), [(-1, 50), (0, 0), (0, 201)])
def test_paging_out_of_range_is_refused(tmp_path: Path, offset: int, limit: int) -> None:
    with _app(_homebox(), SearchIndexes(tmp_path)) as http:
        assert http.get("/search", params={"offset": offset, "limit": limit}).status_code == 422


def test_refresh_starts_a_refresh_and_answers_with_the_status(tmp_path: Path) -> None:
    homebox = _homebox()
    indexes = SearchIndexes(tmp_path)
    with _app(homebox, indexes) as http:
        status = http.post("/search/refresh").json()
        assert set(status) == {"building", "refreshing", "indexed", "total", "updated_at"}
        assert status["refreshing"] is True
        for _ in range(100):
            if not http.get("/search").json()["status"]["refreshing"]:
                break

    assert len(indexes.get("group-1").items) == 2
    assert homebox.calls["list_items"] == 1
