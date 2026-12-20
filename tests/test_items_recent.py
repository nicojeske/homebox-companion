"""Tests for GET /api/items/recent, the feed behind Home's Recently added drawer.

Homebox does the ordering (``orderBy=createdAt``, settled live in
tests/test_recently_added_live.py), so these cover what the route asks Homebox for
and how it projects each item: name, call number, photo and location path.
"""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI
from fastapi.testclient import TestClient


class _StubHomeboxClient:
    """Stand-in for HomeboxClient: canned list page and per-item paths, recording the list call."""

    def __init__(
        self,
        items: list[dict[str, Any]],
        paths: dict[str, list[dict[str, Any]]] | None = None,
    ) -> None:
        self.items = items
        self.paths = paths or {}
        self.list_calls: list[dict[str, Any]] = []

    async def list_items(self, token: str, **kwargs: Any) -> dict[str, Any]:
        self.list_calls.append(kwargs)
        return {"items": self.items, "page": 1, "pageSize": len(self.items), "total": len(self.items)}

    async def get_item_path(self, token: str, item_id: str) -> list[dict[str, Any]]:
        return self.paths[item_id]


def _make_client(stub: _StubHomeboxClient) -> TestClient:
    from server.api import items as items_module
    from server.dependencies import get_client, get_token

    app = FastAPI()
    app.include_router(items_module.router)
    app.dependency_overrides[get_client] = lambda: stub
    app.dependency_overrides[get_token] = lambda: "fake-token"
    return TestClient(app)


# Shapes as Homebox 0.26.1 returns them: list entries carry 'parent' and, when the
# item has a primary photo, 'imageId'; the path ends with the item itself.
DRILL = {
    "id": "item-drill",
    "name": "Cordless Drill",
    "assetId": "000-012",
    "imageId": "att-drill",
    "createdAt": "2026-12-20T10:00:00Z",
    "parent": {"id": "loc-shelf", "name": "Top shelf"},
}
DRILL_PATH = [
    {"type": "location", "id": "loc-garage", "name": "Garage"},
    {"type": "location", "id": "loc-shelf", "name": "Top shelf"},
    {"type": "location", "id": "item-drill", "name": "Cordless Drill"},
]


def test_recent_items_asks_homebox_for_the_newest_eight_by_creation_date() -> None:
    stub = _StubHomeboxClient(items=[DRILL], paths={"item-drill": DRILL_PATH})

    response = _make_client(stub).get("/items/recent")

    assert response.status_code == 200
    assert stub.list_calls == [{"order_by": "createdAt", "page_size": 8}]
    assert response.json() == {
        "items": [
            {
                "id": "item-drill",
                "name": "Cordless Drill",
                "assetId": "000-012",
                "thumbnailId": "att-drill",
                "path": [
                    {"id": "loc-garage", "name": "Garage"},
                    {"id": "loc-shelf", "name": "Top shelf"},
                ],
            }
        ]
    }


def test_recent_item_without_photo_or_location_returns_empty_fields() -> None:
    # Homebox omits 'imageId' with no photo, and has no 'parent' for an item outside any
    # location; its path is then just the item itself. A fresh item's assetId can be "".
    loose = {"id": "item-loose", "name": "Loose cable", "assetId": "", "createdAt": "2026-12-20T11:00:00Z"}
    stub = _StubHomeboxClient(
        items=[loose],
        paths={"item-loose": [{"type": "location", "id": "item-loose", "name": "Loose cable"}]},
    )

    response = _make_client(stub).get("/items/recent")

    assert response.status_code == 200
    assert response.json()["items"] == [
        {"id": "item-loose", "name": "Loose cable", "assetId": None, "thumbnailId": None, "path": []}
    ]


def test_recent_item_path_failure_leaves_its_path_empty() -> None:
    class _PathFailingStub(_StubHomeboxClient):
        async def get_item_path(self, token: str, item_id: str) -> list[dict[str, Any]]:
            raise RuntimeError("Homebox hiccup")

    response = _make_client(_PathFailingStub(items=[DRILL])).get("/items/recent")

    assert response.status_code == 200
    [entry] = response.json()["items"]
    assert entry["name"] == "Cordless Drill"
    assert entry["path"] == []
