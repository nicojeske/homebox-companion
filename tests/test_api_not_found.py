"""An API 404 keeps its own sentence behind the SPA fallback (#213 G3)."""

from __future__ import annotations

import importlib
from pathlib import Path

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    """The app as deployed: with a built frontend beside it."""
    module = importlib.import_module("server.app")
    (tmp_path / "static").mkdir()
    (tmp_path / "static" / "index.html").write_text("<html>app</html>")
    monkeypatch.setattr(module, "__file__", str(tmp_path / "app.py"))
    app = module.create_app()

    async def missing() -> None:
        raise HTTPException(status_code=404, detail="Location not found")

    # Ahead of the static mount, which takes every path left over.
    app.router.add_api_route("/api/test-missing", missing)
    app.router.routes.insert(0, app.router.routes.pop())
    return TestClient(app)


def test_a_route_keeps_its_detail(client: TestClient) -> None:
    response = client.get("/api/test-missing")
    assert response.status_code == 404
    assert response.json() == {"detail": "Location not found"}


def test_the_routers_own_404_is_a_sentence(client: TestClient) -> None:
    response = client.get("/api/nothing-here")
    assert response.status_code == 404
    assert response.json() == {"detail": "That is no longer there"}


def test_other_paths_still_get_the_app(client: TestClient) -> None:
    assert client.get("/items/abc").text == "<html>app</html>"
