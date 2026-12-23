"""``PATCH`` and ``DELETE /api/tags/{id}`` (spec #45, ticket #160) and the Messy tags groups route."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from search_fakes import FakeHomebox

from homebox_companion.search import SearchIndex
from server.services.catch_all import CatchAllLocations
from server.services.dismissals import Dismissals


async def _http(tmp_path: Path) -> tuple[TestClient, FakeHomebox, SearchIndex]:
    from server.api import cleanup, tags
    from server.dependencies import get_catch_all, get_client, get_dismissals, get_search_index, get_token

    h = FakeHomebox()
    for tag_id, name in [("t1", "Cabels"), ("t2", "Cables"), ("t3", "Garden"), ("t4", "Orphan")]:
        h.add_tag(tag_id, name)
    h.add_item("a", "A", tags=("t1", "t3"))
    h.add_item("b", "B", tags=("t1",))
    h.add_item("c", "C", tags=("t2",), archived=True)
    index = SearchIndex("group-1")
    await index.refresh(h, "token")
    h.write_listener = lambda token, write: index.apply(h, token, write)
    app = FastAPI()
    app.include_router(tags.router)
    app.include_router(cleanup.router)
    app.dependency_overrides[get_client] = lambda: h
    app.dependency_overrides[get_token] = lambda: "fake-token"
    app.dependency_overrides[get_search_index] = lambda: index
    catch_all, dismissals = CatchAllLocations(tmp_path / "c.json"), Dismissals(tmp_path / "d.json")
    app.dependency_overrides[get_catch_all] = lambda: catch_all
    app.dependency_overrides[get_dismissals] = lambda: dismissals
    return TestClient(app), h, index


@pytest.mark.asyncio
async def test_groups_route_lists_sets_with_counts_and_unused_tags(tmp_path: Path) -> None:
    http, _, _ = await _http(tmp_path)

    body = http.get("/cleanup/groups", params={"kind": "messy_tag"}).json()

    assert [(g["id"], g["reasons"], [(t["name"], t["itemCount"]) for t in g["tags"]]) for g in body["groups"]] == [
        ("t1", ["name"], [("Cabels", 2), ("Cables", 1)]),
        ("t4", ["unused"], [("Orphan", 0)]),
    ]
    assert http.get("/cleanup").json()["counts"]["messy_tag"] == 2


@pytest.mark.asyncio
async def test_rename_writes_and_updates_the_index(tmp_path: Path) -> None:
    http, h, index = await _http(tmp_path)

    r = http.patch("/tags/t1", json={"name": "Cables 2"})

    assert r.status_code == 200
    assert r.json() == {"id": "t1", "name": "Cables 2"}
    assert h.tags["t1"] == "Cables 2" and index.tags["t1"] == "Cables 2"


@pytest.mark.asyncio
async def test_rename_is_refused_for_a_name_another_tag_has(tmp_path: Path) -> None:
    http, h, _ = await _http(tmp_path)

    r = http.patch("/tags/t1", json={"name": " cables "})

    assert r.status_code == 409
    assert h.tags["t1"] == "Cabels" and h.written == []


@pytest.mark.asyncio
async def test_rename_may_change_only_the_case_of_its_own_name(tmp_path: Path) -> None:
    http, h, _ = await _http(tmp_path)

    assert http.patch("/tags/t1", json={"name": "CABELS"}).status_code == 200
    assert h.tags["t1"] == "CABELS"


@pytest.mark.asyncio
async def test_rename_of_an_unknown_tag_is_404(tmp_path: Path) -> None:
    http, _, _ = await _http(tmp_path)

    assert http.patch("/tags/nope", json={"name": "X"}).status_code == 404


@pytest.mark.asyncio
async def test_delete_takes_the_tag_off_its_items_and_keeps_their_others(tmp_path: Path) -> None:
    http, h, index = await _http(tmp_path)

    r = http.delete("/tags/t1")

    assert r.status_code == 200
    assert r.json() == {"removedFrom": 2}
    assert "t1" not in h.tags and index.items["a"].tag_ids == ("t3",) and index.items["b"].tag_ids == ()


@pytest.mark.asyncio
async def test_only_if_unused_refuses_a_tag_in_use_even_on_a_gone_item(tmp_path: Path) -> None:
    http, h, _ = await _http(tmp_path)

    r = http.delete("/tags/t2", params={"only_if_unused": "true"})

    assert r.status_code == 409
    assert "t2" in h.tags


@pytest.mark.asyncio
async def test_only_if_unused_deletes_an_unused_tag(tmp_path: Path) -> None:
    http, h, _ = await _http(tmp_path)

    r = http.delete("/tags/t4", params={"only_if_unused": "true"})

    assert r.status_code == 200 and r.json() == {"removedFrom": 0}
    assert "t4" not in h.tags


@pytest.mark.asyncio
async def test_items_of_a_tag_lists_its_carriers_gone_ones_included(tmp_path: Path) -> None:
    http, _, _ = await _http(tmp_path)

    r = http.get("/tags/t1/items")

    assert r.status_code == 200
    assert [(i["id"], i["name"]) for i in r.json()["items"]] == [("a", "A"), ("b", "B")]
    assert [i["id"] for i in http.get("/tags/t2/items").json()["items"]] == ["c"]
    assert http.get("/tags/nope/items").status_code == 404


@pytest.mark.asyncio
async def test_tag_list_counts_the_items_carrying_each_tag(tmp_path: Path) -> None:
    http, _, _ = await _http(tmp_path)

    r = http.get("/tags")

    assert r.status_code == 200
    # Gone items count as carrying (as in Messy tags and the only-if-unused delete).
    assert [(t["id"], t["name"], t["itemCount"]) for t in r.json()] == [
        ("t1", "Cabels", 2),
        ("t2", "Cables", 1),
        ("t3", "Garden", 1),
        ("t4", "Orphan", 0),
    ]
