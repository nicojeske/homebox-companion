"""What goes along when a container item is moved: ``inside`` in the Move answer (spec #192, M13)."""

from __future__ import annotations

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from search_fakes import FakeHomebox

from homebox_companion.search import SearchIndex


def _toolbox_homebox(**toolbox: object) -> FakeHomebox:
    """A toolbox in the garage with a case in it, bits in the case, a loose hammer and a sold saw."""
    homebox = FakeHomebox()
    homebox.add_location("garage", "Garage")
    homebox.add_location("bench", "Workbench")
    homebox.add_item("toolbox", "Toolbox", parent="garage", **toolbox)
    homebox.add_item("hammer", "Hammer", parent="toolbox")
    homebox.add_item("case", "Bit case", parent="toolbox")
    homebox.add_item("bit-1", "Bit PH1", parent="case")
    homebox.add_item("bit-2", "Bit PH2", parent="case")
    homebox.add_item("saw", "Saw", parent="toolbox", archived=True)
    homebox.add_item("rake", "Rake", parent="garage")
    return homebox


async def _http(homebox: FakeHomebox, *, built: bool = True) -> TestClient:
    from server.api import item_state
    from server.dependencies import get_borrowers, get_client, get_search_index, get_token

    index = SearchIndex("group-1")
    if built:
        await index.refresh(homebox, "token")
    app = FastAPI()
    app.include_router(item_state.router)
    app.dependency_overrides[get_client] = lambda: homebox
    app.dependency_overrides[get_token] = lambda: "token"
    app.dependency_overrides[get_search_index] = lambda: index
    app.dependency_overrides[get_borrowers] = lambda: None
    return TestClient(app)


def _inside(http: TestClient, item_id: str, location_id: str = "bench") -> int:
    response = http.post(f"/items/{item_id}/state/move", json={"locationId": location_id})
    assert response.status_code == 200
    return response.json()["inside"]


@pytest.mark.asyncio
async def test_counts_everything_nested_but_not_what_is_gone() -> None:
    http = await _http(_toolbox_homebox())

    assert _inside(http, "toolbox") == 4
    assert _inside(http, "case") == 2
    assert _inside(http, "rake") == 0


@pytest.mark.asyncio
async def test_claims_nothing_when_homebox_may_take_the_contents_out() -> None:
    """``syncChildEntityLocations``: Homebox 0.26 puts the contents in the new location instead."""
    http = await _http(_toolbox_homebox(syncChildEntityLocations=True))

    assert _inside(http, "toolbox") == 0


@pytest.mark.asyncio
async def test_claims_nothing_when_the_item_only_came_back_in_place() -> None:
    http = await _http(_toolbox_homebox(archived=True))

    assert _inside(http, "toolbox", "garage") == 0


@pytest.mark.asyncio
async def test_claims_nothing_before_the_index_knows_every_item() -> None:
    http = await _http(_toolbox_homebox(), built=False)

    assert _inside(http, "toolbox") == 0


@pytest.mark.asyncio
async def test_a_container_inside_itself_is_counted_once() -> None:
    homebox = _toolbox_homebox()
    homebox.items["toolbox"]["parent_id"] = "case"
    http = await _http(homebox)

    assert _inside(http, "toolbox") == 4


@pytest.mark.asyncio
async def test_the_item_page_lists_what_is_directly_inside_by_name() -> None:
    from server.api import items
    from server.dependencies import get_client, get_search_index, get_token

    homebox = _toolbox_homebox()
    index = SearchIndex("group-1")
    await index.refresh(homebox, "token")
    app = FastAPI()
    app.include_router(items.router)
    app.dependency_overrides[get_client] = lambda: homebox
    app.dependency_overrides[get_token] = lambda: "token"
    app.dependency_overrides[get_search_index] = lambda: index

    body = TestClient(app).get("/items/toolbox/contents").json()

    assert [(item["id"], item["name"]) for item in body["items"]] == [("case", "Bit case"), ("hammer", "Hammer")]
    assert body["complete"] is True
