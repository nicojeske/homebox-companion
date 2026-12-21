"""Lent out and Gone counts (spec #41, ticket #102): ``counts(index, today)`` and
``GET /api/search/counts`` over an index built from ``FakeHomebox``."""

from __future__ import annotations

from datetime import date
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from search_fakes import FakeHomebox

from homebox_companion.search import SearchIndex
from homebox_companion.search.counts import counts
from homebox_companion.search.indexes import SearchIndexes

TODAY = date(2026, 12, 21)


def _homebox() -> FakeHomebox:
    h = FakeHomebox()
    h.add_item("a", "Drill", fields={"Lent to": "Jonas", "Due back": "2026-12-03"})
    h.add_item("b", "Ladder", fields={"Lent to": "Mia", "Due back": "2026-12-21"})
    h.add_item("c", "Tent", fields={"Lent to": "Sam", "Due back": "2027-01-04"})
    h.add_item("d", "Saw", fields={"Lent to": "Kim"})
    h.add_item("e", "Router", archived=True, fields={"Lent to": "Zed"})
    h.add_item("f", "Hammer")
    return h


async def _index(h: FakeHomebox) -> SearchIndex:
    index = SearchIndex("g")
    await index.refresh(h, "t")
    return index


@pytest.mark.asyncio
async def test_counts_by_the_passed_date() -> None:
    index = await _index(_homebox())

    found = counts(index, TODAY)

    assert (found.lent, found.overdue, found.gone) == (4, 1, 1)
    assert found.first_overdue is not None
    assert (found.first_overdue.item.name, found.first_overdue.borrower) == ("Drill", "Jonas")
    assert found.first_overdue.days_overdue == 18
    assert found.next_due is not None and found.next_due.item.name == "Ladder"  # due today is not overdue

    later = counts(index, date(2027, 1, 10))
    assert (later.overdue, later.next_due) == (3, None)  # Kim has no date
    assert later.first_overdue is not None and later.first_overdue.item.name == "Drill"


@pytest.mark.asyncio
async def test_nothing_lent() -> None:
    h = FakeHomebox()
    h.add_item("f", "Hammer")
    found = counts(await _index(h), TODAY)
    assert (found.lent, found.overdue, found.gone) == (0, 0, 0)
    assert found.first_overdue is None and found.next_due is None


@pytest.mark.asyncio
async def test_route_answers_counts_for_the_device_date(tmp_path: Path) -> None:
    from server.api import search as search_module
    from server.dependencies import get_client, get_search_index, get_search_indexes, get_token

    h = _homebox()
    indexes = SearchIndexes(tmp_path)
    index = indexes.get("fake-group")
    await index.refresh(h, "fake-token")
    app = FastAPI()
    app.include_router(search_module.router)
    app.dependency_overrides[get_client] = lambda: h
    app.dependency_overrides[get_token] = lambda: "fake-token"
    app.dependency_overrides[get_search_indexes] = lambda: indexes
    app.dependency_overrides[get_search_index] = lambda: index
    http = TestClient(app)

    body = http.get("/search/counts", params={"today": "2026-12-21"}).json()
    assert body == {
        "lent": 4,
        "overdue": 1,
        "gone": 1,
        "firstOverdue": {"id": "a", "name": "Drill", "lentTo": "Jonas", "dueBack": "2026-12-03", "daysOverdue": 18},
        "nextDue": {"id": "b", "name": "Ladder", "lentTo": "Mia", "dueBack": "2026-12-21", "daysOverdue": 0},
    }
    assert http.get("/search/counts", params={"today": "2026-12-02"}).json()["overdue"] == 0
