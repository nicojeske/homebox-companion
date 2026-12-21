"""Tests for POST /items/{id}/barcode and /restore (spec #39, Put on an existing item)."""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.test_items_update import FULL_ITEM, _StubHomeboxClient

CODE = "4006381333931"
OTHER = "4260998877664"
UPC_A = "036000291452"  # 12 digits: stored as 0036000291452


def _make(item: dict[str, Any]) -> tuple[TestClient, _StubHomeboxClient]:
    from server.api import item_barcode as module
    from server.dependencies import get_client, get_token

    stub = _StubHomeboxClient(item)
    app = FastAPI()
    app.include_router(module.router)
    app.dependency_overrides[get_client] = lambda: stub
    app.dependency_overrides[get_token] = lambda: "t"
    return TestClient(app), stub


def _with_barcode(value: str) -> dict[str, Any]:
    barcode = {"id": "f-bc", "type": "text", "name": "Barcode", "textValue": value}
    return {**FULL_ITEM, "fields": [*FULL_ITEM["fields"], barcode]}


def test_put_echoes_every_existing_field_id_and_adds_barcode() -> None:
    client, stub = _make(FULL_ITEM)

    response = client.post("/items/item-1/barcode", json={"code": CODE})

    assert response.status_code == 200
    assert response.json() == {"code": CODE, "previousCode": None}
    fields = stub.update_calls[0]["fields"]
    assert fields[: len(FULL_ITEM["fields"])] == FULL_ITEM["fields"]  # ids f1..f4 echoed untouched
    assert [f["id"] for f in fields[:4]] == ["f1", "f2", "f3", "f4"]
    assert fields[-1]["name"] == "Barcode"
    assert fields[-1]["textValue"] == CODE
    assert stub.update_calls[0]["name"] == "Cordless Drill"
    assert stub.update_calls[0]["tagIds"] == ["tag-1"]


def test_put_normalises_a_upc_a() -> None:
    client, stub = _make(FULL_ITEM)
    response = client.post("/items/item-1/barcode", json={"code": UPC_A})
    assert response.json()["code"] == "0" + UPC_A
    assert stub.update_calls[0]["fields"][-1]["textValue"] == "0" + UPC_A


def test_put_rejects_what_is_not_a_barcode() -> None:
    client, stub = _make(FULL_ITEM)
    assert client.post("/items/item-1/barcode", json={"code": "12345"}).status_code == 422
    assert stub.update_calls == []


def test_put_refuses_a_different_barcode_unless_replace() -> None:
    client, stub = _make(_with_barcode(OTHER))

    refused = client.post("/items/item-1/barcode", json={"code": CODE})
    assert refused.status_code == 409
    assert OTHER in refused.json()["detail"]
    assert stub.update_calls == []

    replaced = client.post("/items/item-1/barcode", json={"code": CODE, "replace": True})
    assert replaced.json() == {"code": CODE, "previousCode": OTHER}
    fields = stub.update_calls[0]["fields"]
    assert [f["id"] for f in fields] == ["f1", "f2", "f3", "f4", "f-bc"]  # Barcode keeps its id
    assert fields[-1]["textValue"] == CODE


def test_put_the_same_barcode_again_is_not_a_replacement() -> None:
    client, _ = _make(_with_barcode(CODE))
    response = client.post("/items/item-1/barcode", json={"code": CODE})
    assert response.status_code == 200
    assert response.json()["previousCode"] == CODE


def test_restore_to_no_barcode_removes_the_field_and_keeps_the_rest() -> None:
    client, stub = _make(_with_barcode(CODE))

    response = client.post("/items/item-1/barcode/restore", json={"code": CODE, "previousCode": None})

    assert response.status_code == 200
    assert stub.update_calls[0]["fields"] == FULL_ITEM["fields"]


def test_restore_puts_the_previous_value_back() -> None:
    client, stub = _make(_with_barcode(CODE))

    response = client.post("/items/item-1/barcode/restore", json={"code": CODE, "previousCode": OTHER})

    assert response.status_code == 200
    assert stub.update_calls[0]["fields"][-1] == {"id": "f-bc", "type": "text", "name": "Barcode", "textValue": OTHER}


def test_restore_refused_when_the_barcode_changed_since() -> None:
    client, stub = _make(_with_barcode(OTHER))
    response = client.post("/items/item-1/barcode/restore", json={"code": CODE, "previousCode": None})
    assert response.status_code == 409
    assert stub.update_calls == []


def test_restore_puts_back_a_hand_typed_value_verbatim() -> None:
    client, stub = _make(_with_barcode(CODE))
    response = client.post("/items/item-1/barcode/restore", json={"code": CODE, "previousCode": "ABC 123"})
    assert response.status_code == 200
    assert stub.update_calls[0]["fields"][-1]["textValue"] == "ABC 123"
