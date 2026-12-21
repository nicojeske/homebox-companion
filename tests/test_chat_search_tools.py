"""The chat tools ``search_items`` and ``list_items`` read the search index (spec #41, T12)."""

from __future__ import annotations

import asyncio
import tempfile
from datetime import date
from pathlib import Path
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from search_fakes import FakeEmbedder, FakeHomebox

from homebox_companion.mcp.executor import ToolExecutor
from homebox_companion.search import SearchIndex
from server.services.borrowers import Borrowers
from server.services.item_state_tools import ItemStateTools

TODAY = date(2026, 12, 19)


def _home() -> FakeHomebox:
    home = FakeHomebox()
    home.add_location("garage", "Garage")
    home.add_location("shelf", "Shelf A", parent="garage")
    home.add_location("kitchen", "Kitchen")
    home.add_tag("t-tools", "Tools")
    home.add_tag("t-power", "Power")
    home.add_item("saw", "Hand saw", parent="garage", tags=("t-tools",))
    home.add_item("drill", "Bosch drill", parent="shelf", tags=("t-tools", "t-power"))
    home.add_item("kettle", "Electric kettle", parent="kitchen", tags=("t-power",))
    home.add_item(
        "lent",
        "Ladder",
        parent="garage",
        fields={"Lent to": "Jonas", "Lent since": "2026-12-01", "Due back": "2026-12-10"},
    )
    home.add_item("old", "Old radio", parent="garage", archived=True)
    return home


def _executor(home: FakeHomebox | None = None, embedder: FakeEmbedder | None = None) -> ToolExecutor:
    home = home or _home()
    index = SearchIndex("g", embedder=lambda: embedder)

    async def build() -> None:  # refresh starts a task: it needs a running loop
        await index.refresh(home, "t")  # ty: ignore[invalid-argument-type]

    asyncio.run(build())

    async def provider(client: Any, token: str) -> SearchIndex:
        return index

    borrowers = Borrowers(Path(tempfile.mkdtemp()) / "borrowers.json")
    return ToolExecutor(home, item_states=ItemStateTools(lambda: borrowers), search_index=provider)  # ty: ignore[invalid-argument-type]


def _run(executor: ToolExecutor, name: str, params: dict[str, Any]):
    return asyncio.run(executor.execute(name, params, "t", today=TODAY))


def _names(items: list[dict[str, Any]]) -> list[str]:
    return [item["name"] for item in items]


def test_search_finds_the_drill_despite_a_typo() -> None:
    result = _run(_executor(), "search_items", {"query": "dril"})

    assert result.success, result.error
    assert _names(result.data["items"]) == ["Bosch drill"]
    assert result.data["items"][0]["path"] == "Garage › Shelf A"
    assert result.data["did_you_mean"] == "drill"


def test_search_items_never_asks_homebox_for_a_q_search() -> None:
    home = _home()
    executor = _executor(home)
    calls = home.calls.copy()

    _run(executor, "search_items", {"query": "saw"})

    assert home.calls == calls  # answered from the index alone


def test_no_hit_returns_related_by_meaning() -> None:
    result = _run(_executor(embedder=FakeEmbedder()), "search_items", {"query": "Wasserkocher"})

    assert result.data["items"] == []
    assert _names(result.data["related"]) == ["Electric kettle"]


def test_related_is_empty_without_an_embedder() -> None:
    result = _run(_executor(), "search_items", {"query": "Wasserkocher"})

    assert result.success
    assert result.data["related"] == []


def test_items_carry_their_state() -> None:
    items = _run(_executor(), "search_items", {"query": "ladder"}).data["items"]

    assert items[0]["state"]["status"] == "lent"
    assert items[0]["state"]["loan"]["lentTo"] == "Jonas"
    assert items[0]["state"]["loan"]["overdue"] is True


def test_search_filters_by_tag_name_location_name_and_state() -> None:
    executor = _executor()

    both = _run(executor, "search_items", {"query": "", "tags": ["tools", "power"]}).data["items"]
    nested = _run(executor, "search_items", {"query": "", "location": "garage"}).data["items"]
    lent = _run(executor, "search_items", {"query": "", "state": "lent"}).data["items"]
    gone = _run(executor, "search_items", {"query": "", "state": "gone"}).data["items"]

    assert _names(both) == ["Bosch drill"]
    assert {"Bosch drill", "Hand saw", "Ladder"} <= set(_names(nested))
    assert _names(lent) == ["Ladder"]
    assert _names(gone) == ["Old radio"]


def test_tag_mode_any_widens_the_filter() -> None:
    result = _run(_executor(), "search_items", {"query": "", "tags": ["Tools", "Power"], "tag_mode": "any"})

    assert set(_names(result.data["items"])) == {"Bosch drill", "Hand saw", "Electric kettle"}


def test_an_unknown_location_or_tag_is_an_error_the_assistant_can_read() -> None:
    executor = _executor()

    assert _run(executor, "search_items", {"query": "x", "location": "Attic"}).error == "Location 'Attic' not found"
    assert _run(executor, "list_items", {"tag_ids": ["Nope"]}).error == "Tag 'Nope' not found"


def test_list_items_by_location_name_includes_nested_locations_a_to_z_gone_ones_last() -> None:
    result = _run(_executor(), "list_items", {"location_name": "garage"})

    assert _names(result.data["items"]) == ["Bosch drill", "Hand saw", "Ladder", "Old radio"]
    assert result.data["items"][-1]["state"]["status"] == "gone"
    assert result.data["pagination"]["total"] == 4


def test_list_items_by_location_id_tag_mode_and_state() -> None:
    executor = _executor()

    by_id = _run(executor, "list_items", {"location_id": "shelf"}).data["items"]
    any_tag = _run(executor, "list_items", {"tag_ids": ["t-tools", "t-power"], "tag_mode": "any"}).data["items"]
    lent = _run(executor, "list_items", {"state": "lent"}).data["items"]
    gone = _run(executor, "list_items", {"state": "gone"}).data["items"]

    assert _names(by_id) == ["Bosch drill"]
    assert _names(any_tag) == ["Bosch drill", "Electric kettle", "Hand saw"]
    assert _names(lent) == ["Ladder"]
    assert lent[0]["state"]["status"] == "lent"
    assert _names(gone) == ["Old radio"]
    assert gone[0]["state"]["status"] == "gone"


def test_list_items_without_filters_is_a_to_z_and_pages() -> None:
    executor = _executor()

    first = _run(executor, "list_items", {"page_size": 2}).data
    second = _run(executor, "list_items", {"page_size": 2, "page": 2}).data

    third = _run(executor, "list_items", {"page_size": 2, "page": 3}).data

    assert _names(first["items"]) == ["Bosch drill", "Electric kettle"]
    assert _names(second["items"]) == ["Hand saw", "Ladder"]
    assert _names(third["items"]) == ["Old radio"]  # gone: after every item that isn't
    assert first["pagination"]["total"] == 5


def test_non_compact_entries_are_full_views_with_state() -> None:
    item = _run(_executor(), "list_items", {"state": "lent", "compact": False}).data["items"][0]

    assert item["url"].endswith("/item/lent")
    assert item["state"]["status"] == "lent"


def test_without_an_index_the_tools_say_search_is_not_available() -> None:
    executor = ToolExecutor(_home())  # ty: ignore[invalid-argument-type]

    result = _run(executor, "search_items", {"query": "saw"})

    assert (result.success, result.error) == (False, "Search is not available.")


def test_mcp_endpoint_returns_the_same_results() -> None:
    from server.api import mcp as module
    from server.dependencies import get_executor, require_auth

    executor = _executor()
    app = FastAPI()
    app.include_router(module.router)
    app.dependency_overrides[get_executor] = lambda: executor
    app.dependency_overrides[require_auth] = lambda: None
    client = TestClient(app)

    response = client.post("/mcp/v1/tools/search_items", json={"token": "t", "query": "dril"})
    tools = client.get("/mcp/v1/tools").json()["tools"]

    assert response.status_code == 200, response.text
    assert response.json()["data"] == _run(executor, "search_items", {"query": "dril"}).data
    assert {"search_items", "list_items"} <= set(tools)


@pytest.fixture(autouse=True)
def _chat_enabled(monkeypatch: pytest.MonkeyPatch) -> None:
    from homebox_companion import settings

    monkeypatch.setattr(settings, "chat_enabled", True, raising=False)
