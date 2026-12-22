"""The item state service's AddQuantity (spec #192, One more of these)."""

from __future__ import annotations

from typing import Any

import pytest
from fastapi import HTTPException

from server.services.item_state import AddQuantity, Undo
from tests.test_item_state import LENT, _Homebox, _item, _run, _texts
from tests.test_item_state_routes import DEVICE_TODAY, _make


def _with(quantity: int, **more: Any) -> dict[str, Any]:
    return {**_item(), "quantity": quantity, **more}


def test_adds_to_the_quantity_read_from_homebox_and_keeps_everything_else() -> None:
    stub = _Homebox({**_item(**LENT), "quantity": 2})

    result = _run(stub, AddQuantity(1))

    payload = stub.update_calls[0]
    assert payload["quantity"] == 3
    assert payload["parentId"] == "loc-a"
    assert _texts(stub.item)["Lent to"] == "Jonas"
    assert result.state.status == "lent"
    assert result.message == f"Now 3 of {stub.item['name']}"
    assert result.undo.before.entity == {"quantity": 2}
    assert result.undo.after.entity == {"quantity": 3}


@pytest.mark.parametrize("before", [0, 1, 7])
def test_undo_restores_the_quantity(before: int) -> None:
    stub = _Homebox(_with(before))
    added = _run(stub, AddQuantity(1))

    _run(stub, Undo(added.undo))

    assert stub.item["quantity"] == before


def test_undo_after_the_quantity_changed_elsewhere_is_refused() -> None:
    stub = _Homebox(_with(2))
    added = _run(stub, AddQuantity(1))
    stub.item = {**stub.item, "quantity": 9}

    with pytest.raises(HTTPException) as refused:
        _run(stub, Undo(added.undo))

    assert refused.value.status_code == 409
    assert stub.item["quantity"] == 9


def test_a_gone_item_is_409() -> None:
    stub = _Homebox(_with(2, archived=True))

    with pytest.raises(HTTPException) as refused:
        _run(stub, AddQuantity(1))

    assert refused.value.status_code == 409
    assert stub.update_calls == []


def test_the_route_adds_the_count_and_refuses_less_than_one() -> None:
    client, stub = _make(_with(2))
    url = "/items/item-1/state/add-quantity"

    assert client.post(url, json={"count": 0}, headers=DEVICE_TODAY).status_code == 422
    response = client.post(url, json={"count": 1}, headers=DEVICE_TODAY)

    assert response.status_code == 200
    assert response.json()["undo"]["after"]["entity"] == {"quantity": 3}
    assert stub.item["quantity"] == 3
