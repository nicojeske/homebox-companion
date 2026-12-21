"""Search filters, ordering and Places (spec #41, ticket #98), through ``search(index, SearchQuery)``
and ``GET /api/search``, over an index built from ``FakeHomebox``."""

from __future__ import annotations

from datetime import date
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from search_fakes import FakeHomebox

from homebox_companion.search import SearchIndex, SearchQuery, search
from homebox_companion.search.indexes import SearchIndexes

TODAY = date(2026, 12, 21)


def _homebox() -> FakeHomebox:
    h = FakeHomebox()
    h.add_location("basement", "Basement")
    h.add_location("shelf", "Shelf A", parent="basement")
    h.add_location("box3", "Box 3", parent="shelf")
    h.add_location("garage", "Garage")
    h.add_tag("tools", "Tools")
    h.add_tag("garage-tag", "Garage")
    h.add_item("saw", "Saw", parent="garage", tags=("tools", "garage-tag"))
    h.add_item("hammer", "hammer", parent="garage", tags=("tools",))
    h.add_item("broom", "Broom", parent="garage", tags=("garage-tag",))
    h.add_item("axe", "Axe", parent="shelf")
    h.add_item("rope", "Rope", parent="box3", tags=("tools",))
    h.add_item("old", "Old tool", parent="garage", archived=True)
    return h


async def _index(h: FakeHomebox) -> SearchIndex:
    index = SearchIndex("g")
    await index.refresh(h, "t")
    return index


async def _names(h: FakeHomebox, **query: object) -> list[str]:
    result = search(await _index(h), SearchQuery(today=TODAY, **query))  # ty: ignore[invalid-argument-type]
    return [hit.item.name for hit in result.hits]


@pytest.mark.asyncio
async def test_tags_all_return_only_items_with_both() -> None:
    assert await _names(_homebox(), tags=("tools", "garage-tag")) == ["Saw"]


@pytest.mark.asyncio
async def test_tags_any_return_items_with_either() -> None:
    names = await _names(_homebox(), tags=("tools", "garage-tag"), tag_mode="any")
    assert names == ["Broom", "hammer", "Rope", "Saw"]


@pytest.mark.asyncio
async def test_location_includes_nested_locations_and_is_a_to_z() -> None:
    assert await _names(_homebox(), location="basement") == ["Axe", "Rope"]


@pytest.mark.asyncio
async def test_empty_query_without_filters_is_recently_added() -> None:
    names = await _names(_homebox())
    assert names[:2] == ["Old tool", "Rope"]


@pytest.mark.asyncio
async def test_filters_combine_and_narrow_a_typed_query() -> None:
    h = _homebox()
    assert await _names(h, location="garage", tags=("tools",)) == ["hammer", "Saw"]
    assert await _names(h, q="saw", location="basement") == []
    assert await _names(h, q="saw", tags=("tools",)) == ["Saw"]


@pytest.mark.asyncio
async def test_state_lent_orders_overdue_first_then_due_date_then_undated_by_since() -> None:
    h = FakeHomebox()
    loans = {
        "undated-new": {"Lent to": "A", "Lent since": "2026-12-01"},
        "undated-old": {"Lent to": "B", "Lent since": "2026-10-01"},
        "future": {"Lent to": "C", "Lent since": "2026-12-01", "Due back": "2027-01-10"},
        "today": {"Lent to": "D", "Lent since": "2026-12-01", "Due back": "2026-12-21"},
        "overdue-1": {"Lent to": "E", "Lent since": "2026-12-01", "Due back": "2026-12-20"},
        "overdue-30": {"Lent to": "F", "Lent since": "2026-11-01", "Due back": "2026-11-21"},
    }
    for name, fields in loans.items():
        h.add_item(name, name, fields=fields)
    h.add_item("home", "home")
    h.add_item("gone", "gone", archived=True, fields={"Lent to": "Z"})

    assert await _names(h, state="lent") == [
        "overdue-30",
        "overdue-1",
        "today",
        "future",
        "undated-old",
        "undated-new",
    ]


@pytest.mark.asyncio
async def test_overdue_follows_the_requested_day_not_the_clock() -> None:
    h = FakeHomebox()
    h.add_item("a", "a", fields={"Lent to": "X", "Due back": "2026-12-25"})
    h.add_item("b", "b", fields={"Lent to": "Y", "Due back": "2026-12-22"})
    h.add_item("c", "c", fields={"Lent to": "Z"})
    index = await _index(h)

    early = [x.item.id for x in search(index, SearchQuery(state="lent", today=date(2026, 12, 21))).hits]
    late = [x.item.id for x in search(index, SearchQuery(state="lent", today=date(2027, 1, 1))).hits]

    assert early == ["b", "a", "c"]  # none overdue: by due date
    assert late == ["b", "a", "c"]  # both overdue: b by 10 days, a by 7
    assert search(index, SearchQuery(state="lent", today=date(2026, 12, 23))).hits[0].item.id == "b"


@pytest.mark.asyncio
async def test_state_gone_orders_newest_gone_date_first_and_undated_last() -> None:
    h = FakeHomebox()
    h.add_item("a", "a", archived=True, fields={"Gone reason": "Lost", "Gone date": "2026-01-01"})
    h.add_item("b", "b", archived=True, fields={"Gone reason": "Sold", "Gone date": "2026-11-01"})
    h.add_item("c", "c", archived=True)
    h.add_item("d", "d")
    assert await _names(h, state="gone") == ["b", "a", "c"]


@pytest.mark.asyncio
async def test_typed_query_ranks_by_relevance_with_gone_last() -> None:
    h = FakeHomebox()
    h.add_item("a", "Tool kit", archived=True)
    h.add_item("b", "Toolbox")
    h.add_item("c", "Tool")
    assert await _names(h, q="tool") == ["Tool", "Toolbox", "Tool kit"]


@pytest.mark.asyncio
async def test_places_list_matching_locations_with_path_and_count_gone_excluded() -> None:
    h = _homebox()
    h.add_location("garage2", "Garage shelf", parent="garage")
    h.add_item("x", "Lamp", parent="garage2")
    index = await _index(h)

    result = search(index, SearchQuery(q="garage", today=TODAY))

    assert [(p.location.name, p.item_count) for p in result.places] == [("Garage", 4), ("Garage shelf", 1)]
    assert [s.name for s in result.places[0].path] == ["Garage"]
    assert [s.name for s in result.places[1].path] == ["Garage", "Garage shelf"]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("q", "places"),
    [
        ("garge", ["Garage"]),  # a typo within the budget
        ("gar", ["Garage"]),  # the word being typed
        ("shelf a", ["Shelf A"]),
        ("basment shelf", []),  # every word must match the one location's name
        ("arag", []),  # inside a word is not a match, as for items
        ("box", ["Box 3"]),
    ],
)
async def test_places_match_location_names_by_the_same_word_rules_as_items(q: str, places: list[str]) -> None:
    index = await _index(_homebox())

    assert [p.location.name for p in search(index, SearchQuery(q=q)).places] == places


@pytest.mark.asyncio
async def test_places_are_at_most_three_and_not_for_an_empty_query() -> None:
    h = FakeHomebox()
    for number in range(5):
        h.add_location(f"box{number}", f"Box {number}")
    index = await _index(h)

    assert len(search(index, SearchQuery(q="box")).places) == 3
    assert search(index, SearchQuery(q="")).places == []
    assert search(index, SearchQuery(location="box1")).places == []


@pytest.mark.asyncio
async def test_route_takes_filters_and_today_and_returns_places_and_loans(tmp_path: Path) -> None:
    from server.api import search as search_module
    from server.dependencies import get_client, get_search_indexes, get_token

    h = _homebox()
    h.add_item(
        "drill",
        "Drill",
        parent="garage",
        fields={"Lent to": "Jonas", "Lent since": "2026-12-01", "Due back": "2026-12-10"},
    )
    indexes = SearchIndexes(tmp_path)
    await indexes.get("fake-group").refresh(h, "fake-token")
    app = FastAPI()
    app.include_router(search_module.router)
    app.dependency_overrides[get_client] = lambda: h
    app.dependency_overrides[get_token] = lambda: "fake-token"
    app.dependency_overrides[get_search_indexes] = lambda: indexes
    index = indexes.get("fake-group")
    from server.dependencies import get_search_index

    app.dependency_overrides[get_search_index] = lambda: index
    http = TestClient(app)

    lent = http.get("/search", params={"state": "lent", "today": "2026-12-21"}).json()
    assert [hit["name"] for hit in lent["hits"]] == ["Drill"]
    assert lent["hits"][0]["state"]["loan"] == {
        "lentTo": "Jonas",
        "lentSince": "2026-12-01",
        "dueBack": "2026-12-10",
        "overdue": True,
        "dueToday": False,
        "daysOverdue": 11,
    }
    on_time = http.get("/search", params={"state": "lent", "today": "2026-12-10"}).json()
    assert on_time["hits"][0]["state"]["loan"]["overdue"] is False

    both = http.get("/search", params=[("tags", "tools"), ("tags", "garage-tag")]).json()
    assert [hit["name"] for hit in both["hits"]] == ["Saw"]
    any_ = http.get("/search", params=[("tags", "tools"), ("tags", "garage-tag"), ("tag_mode", "any")]).json()
    assert any_["total"] == 4

    placed = http.get("/search", params={"q": "garage"}).json()
    assert placed["places"][0] == {
        "id": "garage",
        "name": "Garage",
        "path": [{"id": "garage", "name": "Garage"}],
        "itemCount": 4,
    }


@pytest.mark.asyncio
async def test_the_a_to_z_order_lists_gone_items_last_and_pages() -> None:
    homebox = FakeHomebox()
    homebox.add_item("b", "banana")
    homebox.add_item("a", "Apple", archived=True)
    homebox.add_item("c", "Cherry")
    homebox.add_item("d", "date")
    index = SearchIndex("g")
    await index.refresh(homebox, "t")

    first = search(index, SearchQuery(order="az", limit=2))
    second = search(index, SearchQuery(order="az", offset=2, limit=2))

    assert [hit.item.name for hit in first.hits + second.hits] == ["banana", "Cherry", "date", "Apple"]
    assert first.total == 4
