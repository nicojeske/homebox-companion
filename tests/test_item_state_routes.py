"""The item state endpoints (spec #40): lend, returned and undo, with today from the device."""

from __future__ import annotations

import json
import tempfile
from pathlib import Path
from typing import Any

from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.test_item_state import LENT, _Homebox, _item, _texts

DEVICE_TODAY = {"X-Local-Date": "2026-12-19"}


def _make(item: dict[str, Any], borrowers_file: Path | None = None) -> tuple[TestClient, _Homebox]:
    from server.api import item_state as module
    from server.dependencies import get_borrowers, get_client, get_token
    from server.services.borrowers import Borrowers

    stub = _Homebox(item)
    app = FastAPI()
    app.include_router(module.router)
    app.dependency_overrides[get_client] = lambda: stub
    app.dependency_overrides[get_token] = lambda: "t"
    borrowers = Borrowers(borrowers_file or Path(tempfile.mkdtemp()) / "borrowers.json")
    app.dependency_overrides[get_borrowers] = lambda: borrowers
    return TestClient(app), stub


def test_lend_uses_the_device_date_and_answers_with_the_snapshot() -> None:
    client, stub = _make(_item())

    response = client.post(
        "/items/item-1/state/lend", json={"borrower": "Jonas", "dueBack": "2026-12-24"}, headers=DEVICE_TODAY
    )

    assert response.status_code == 200
    body = response.json()
    assert body["message"] == "Lent to Jonas"
    assert body["undo"] == {
        "before": {"fields": {"Lent to": None, "Lent since": None, "Due back": None}, "entity": {}},
        "after": {"fields": {"Lent to": "Jonas", "Lent since": "2026-12-19", "Due back": "2026-12-24"}, "entity": {}},
    }
    assert body["state"]["loan"] == {
        "lentTo": "Jonas",
        "lentSince": "2026-12-19",
        "dueBack": "2026-12-24",
        "overdue": False,
        "dueToday": False,
        "daysOverdue": 0,
    }
    assert _texts(stub.item)["Lent since"] == "2026-12-19"


def test_lend_refuses_a_bad_date_and_unknown_keys() -> None:
    client, stub = _make(_item())

    assert client.post("/items/item-1/state/lend", json={"borrower": "J", "dueBack": "1 Dec"}).status_code == 422
    assert client.post("/items/item-1/state/lend", json={"borrower": "J", "name": "x"}).status_code == 422
    assert stub.update_calls == []


def test_lend_refuses_due_back_before_lent_since() -> None:
    client, stub = _make(_item())

    response = client.post(
        "/items/item-1/state/lend", json={"borrower": "J", "lentSince": "2026-12-21", "dueBack": "2026-12-01"}
    )
    same_day = client.post(
        "/items/item-1/state/lend", json={"borrower": "J", "lentSince": "2026-12-21", "dueBack": "2026-12-21"}
    )

    assert response.status_code == 422
    assert response.json()["detail"] == "Due back is before Lent since"
    assert same_day.status_code == 200
    assert len(stub.update_calls) == 1


def test_returned_then_undo_puts_the_loan_back() -> None:
    client, stub = _make(_item(**LENT))

    returned = client.post("/items/item-1/state/returned", headers=DEVICE_TODAY)
    assert returned.status_code == 200
    assert returned.json()["state"] == {"status": "home", "loan": None, "gone": None}

    undone = client.post("/items/item-1/state/undo", json=returned.json()["undo"], headers=DEVICE_TODAY)

    assert undone.status_code == 200
    assert {k: v for k, v in _texts(stub.item).items() if k in LENT} == LENT
    assert undone.json()["state"]["loan"]["daysOverdue"] == 18


def test_undo_refuses_names_no_state_change_writes() -> None:
    client, stub = _make(_item())

    sneaky = {"before": {"fields": {"Barcode": None}}, "after": {"fields": {"Barcode": "4006381333931"}}}
    response = client.post("/items/item-1/state/undo", json=sneaky)

    assert response.status_code == 422
    assert stub.update_calls == []


def test_returned_at_home_is_a_conflict() -> None:
    client, _ = _make(_item())

    response = client.post("/items/item-1/state/returned")

    assert response.status_code == 409
    assert "not lent out" in response.json()["detail"]


def test_item_detail_carries_the_state_for_the_device_date() -> None:
    from server.api import items as items_module
    from server.dependencies import get_client, get_token

    stub = _Homebox(_item(**{**LENT, "Due back": "2026-12-19"}))
    app = FastAPI()
    app.include_router(items_module.router)
    app.dependency_overrides[get_client] = lambda: stub
    app.dependency_overrides[get_token] = lambda: "t"

    due_today = TestClient(app).get("/items/item-1", headers=DEVICE_TODAY).json()["state"]
    late = TestClient(app).get("/items/item-1", headers={"X-Local-Date": "2026-12-21"}).json()["state"]

    assert due_today["loan"]["dueToday"] is True
    assert due_today["loan"]["overdue"] is False
    assert (late["loan"]["overdue"], late["loan"]["daysOverdue"]) == (True, 2)


def test_lend_writes_the_known_spelling_and_remembers_the_name(tmp_path: Path) -> None:
    file = tmp_path / "borrowers.json"
    client, stub = _make(_item(), file)
    stub.seed_values = ["Jonas"]

    response = client.post("/items/item-1/state/lend", json={"borrower": " jonas "}, headers=DEVICE_TODAY)
    client.post("/items/item-1/state/lend", json={"borrower": "Ben"}, headers=DEVICE_TODAY)

    assert response.json()["message"] == "Lent to Jonas"
    assert [b["name"] for b in json.loads(file.read_text())["borrowers"]] == ["Jonas", "Ben"]


def test_a_refused_lend_is_not_remembered(tmp_path: Path) -> None:
    file = tmp_path / "borrowers.json"
    client, stub = _make(_item(), file)
    stub.seed_values = ["Jonas"]

    assert client.post("/items/item-1/state/lend", json={"borrower": "  "}).status_code == 422

    assert [b["name"] for b in json.loads(file.read_text())["borrowers"]] == ["Jonas"]  # only the seed
    assert all(b["used"] is None for b in json.loads(file.read_text())["borrowers"])


def test_gone_then_not_gone_through_the_endpoints() -> None:
    client, stub = _make({**_item(), "soldTo": "", "soldPrice": 0, "soldDate": ""})

    gone = client.post(
        "/items/item-1/state/gone",
        json={"reason": "Sold", "date": "2026-12-18", "buyer": "Max", "price": 40, "note": "eBay"},
        headers=DEVICE_TODAY,
    )

    assert gone.status_code == 200
    assert gone.json()["message"] == "Gone: sold to Max"
    assert gone.json()["state"] == {
        "status": "gone",
        "loan": None,
        "gone": {"reason": "Sold", "date": "2026-12-18", "buyer": "Max", "price": 40.0},
    }
    assert (stub.item["archived"], stub.item["soldDate"]) == (True, "2026-12-18")

    back = client.post("/items/item-1/state/not-gone", headers=DEVICE_TODAY)

    assert back.status_code == 200
    assert back.json()["state"]["status"] == "home"
    assert stub.item["archived"] is False


def test_gone_refuses_an_unknown_reason_a_negative_price_and_unknown_keys() -> None:
    client, stub = _make(_item())

    for body in ({"reason": "Burnt"}, {"reason": "Sold", "price": -1}, {"reason": "Lost", "where": "x"}):
        assert client.post("/items/item-1/state/gone", json=body).status_code == 422
    assert stub.update_calls == []


def test_not_gone_on_an_item_at_home_is_a_conflict() -> None:
    client, _ = _make(_item())

    response = client.post("/items/item-1/state/not-gone")

    assert response.status_code == 409
    assert "is not gone" in response.json()["detail"]
