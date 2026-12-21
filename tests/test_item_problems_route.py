"""``GET /api/items/{item_id}/problems`` (spec #42, ticket #106)."""

from __future__ import annotations

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from search_fakes import FakeHomebox

from homebox_companion.search import SearchIndex


async def _client(homebox: FakeHomebox) -> TestClient:
    from server.api import item_problems
    from server.dependencies import get_client, get_search_index, get_token

    index = SearchIndex("group-1")
    await index.refresh(homebox, "token")
    app = FastAPI()
    app.include_router(item_problems.router)
    app.dependency_overrides[get_client] = lambda: homebox
    app.dependency_overrides[get_token] = lambda: "fake-token"
    app.dependency_overrides[get_search_index] = lambda: index
    return TestClient(app)


@pytest.mark.asyncio
async def test_returns_the_open_hints_of_one_item() -> None:
    homebox = FakeHomebox()
    homebox.add_location("loc", "Garage")
    homebox.add_item("x", "Kabel", parent="loc", image_id="att-1", assetId="000-123")
    homebox.add_item("ok", "Bosch drill 18V", parent="loc", image_id="att-2", assetId="000-124")
    http = await _client(homebox)

    assert http.get("/items/x/problems").json() == {"problems": ["vague_name"]}
    assert http.get("/items/ok/problems").json() == {"problems": []}


@pytest.mark.asyncio
async def test_unknown_item_is_404() -> None:
    http = await _client(FakeHomebox())
    assert http.get("/items/nope/problems").status_code == 404
