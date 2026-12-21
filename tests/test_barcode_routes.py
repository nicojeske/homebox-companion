"""The product barcode routes: ``/api/barcode/{code}/items`` and ``/api/barcode/{code}/lookup``.

Homebox is a stub with the shapes it returns (list summaries carry ``parent``,
``archived`` and, with a photo, ``imageId``; the path ends with the item itself; see
tests/test_barcode_live.py). The lookup service is the real one over a faked UPCitemdb.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from server.services.barcode_lookup import BarcodeLookup

STABILO = "4006381333931"


class _StubHomeboxClient:
    def __init__(self, items: list[dict[str, Any]], paths: dict[str, list[dict[str, Any]]]) -> None:
        self.items = items
        self.paths = paths
        self.list_calls: list[dict[str, Any]] = []

    async def list_items(self, token: str, **kwargs: Any) -> dict[str, Any]:
        self.list_calls.append(kwargs)
        return {"items": self.items, "page": 1, "pageSize": 100, "total": len(self.items)}

    async def get_item_path(self, token: str, item_id: str) -> list[dict[str, Any]]:
        return self.paths[item_id]


PEN = {
    "id": "item-pen",
    "name": "Fineliner set",
    "assetId": "000-044",
    "imageId": "att-pen",
    "archived": False,
    "parent": {"id": "loc-drawer", "name": "Desk drawer"},
}
OLD_PEN = {"id": "item-old-pen", "name": "Old fineliners", "assetId": "", "archived": True}
PATHS = {
    "item-pen": [
        {"type": "location", "id": "loc-office", "name": "Office"},
        {"type": "location", "id": "loc-drawer", "name": "Desk drawer"},
        {"type": "location", "id": "item-pen", "name": "Fineliner set"},
    ],
    "item-old-pen": [{"type": "location", "id": "item-old-pen", "name": "Old fineliners"}],
}


def _app(stub: _StubHomeboxClient, lookup: BarcodeLookup | None = None) -> TestClient:
    from server.api import barcodes as barcodes_module
    from server.dependencies import get_barcode_lookup, get_client, get_token

    app = FastAPI()
    app.include_router(barcodes_module.router)
    app.dependency_overrides[get_client] = lambda: stub
    app.dependency_overrides[get_token] = lambda: "fake-token"
    if lookup is not None:
        app.dependency_overrides[get_barcode_lookup] = lambda: lookup
    return TestClient(app)


def test_items_lists_every_item_carrying_the_barcode_archived_included() -> None:
    stub = _StubHomeboxClient([PEN, OLD_PEN], PATHS)

    response = _app(stub).get(f"/barcode/{STABILO}/items")

    assert response.status_code == 200
    assert stub.list_calls == [{"custom_fields": {"Barcode": STABILO}, "include_archived": True, "page_size": 100}]
    assert response.json() == {
        "code": STABILO,
        "items": [
            {
                "id": "item-pen",
                "name": "Fineliner set",
                "assetId": "000-044",
                "thumbnailId": "att-pen",
                "archived": False,
                "path": [{"id": "loc-office", "name": "Office"}, {"id": "loc-drawer", "name": "Desk drawer"}],
            },
            {
                "id": "item-old-pen",
                "name": "Old fineliners",
                "assetId": None,
                "thumbnailId": None,
                "archived": True,
                "path": [],
            },
        ],
    }


def test_items_matches_on_the_normalised_code() -> None:
    stub = _StubHomeboxClient([], PATHS)

    response = _app(stub).get("/barcode/036000291452/items")

    assert response.json() == {"code": "0036000291452", "items": []}
    assert stub.list_calls[0]["custom_fields"] == {"Barcode": "0036000291452"}


@pytest.mark.parametrize("route", ["items", "lookup"])
def test_a_code_that_is_not_a_product_barcode_is_refused(route: str) -> None:
    stub = _StubHomeboxClient([], PATHS)

    response = _app(stub).get(f"/barcode/4006381333932/{route}")

    assert response.status_code == 422
    assert stub.list_calls == []


def test_lookup_returns_the_product_and_serves_the_second_call_from_the_cache(tmp_path: Path) -> None:
    # A trimmed hit as UPCitemdb's trial endpoint returns it (full recording in test_barcode_lookup.py).
    calls: list[str] = []

    def upcitemdb(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.params["upc"])
        item = {
            "ean": STABILO,
            "title": "Stabilo Point 88 Fineliner Marker Pen 0.4mm 88/57 Azure 5 Pieces",
            "brand": "STABILO",
            "category": "Office Supplies > Office Instruments > Writing & Drawing Instruments > Pens & Pencils > Pens",
            "images": ["http://www.misterart.com/static/images/skupix/1200x1600/9/s98580.jpg"],
        }
        return httpx.Response(200, json={"code": "OK", "total": 1, "offset": 0, "items": [item]})

    lookup = BarcodeLookup(tmp_path / "cache.json", transport=httpx.MockTransport(upcitemdb))
    client = _app(_StubHomeboxClient([], PATHS), lookup)

    first = client.get(f"/barcode/{STABILO}/lookup")
    second = client.get(f"/barcode/{STABILO}/lookup")
    again = client.get(f"/barcode/{STABILO}/lookup", params={"refresh": "true"})

    assert first.status_code == 200
    body = first.json()
    assert body["code"] == STABILO
    assert body["status"] == "hit"
    assert body["cached"] is False
    assert body["product"] == {
        "title": "Stabilo Point 88 Fineliner Marker Pen 0.4mm 88/57 Azure 5 Pieces",
        "brand": "STABILO",
        "image_url": "http://www.misterart.com/static/images/skupix/1200x1600/9/s98580.jpg",
        "category": "Office Supplies > Office Instruments > Writing & Drawing Instruments > Pens & Pencils > Pens",
    }
    assert body["looked_up_at"]
    assert second.json()["cached"] is True
    assert again.json()["cached"] is False
    assert calls == [STABILO, STABILO]
