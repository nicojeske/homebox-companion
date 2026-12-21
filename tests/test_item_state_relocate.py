"""The item state service's Relocate (spec #45, Merge locations): a new place that keeps the state."""

from __future__ import annotations

import pytest
from fastapi import HTTPException

from server.dependencies import get_client
from server.services.item_state import Gone, Relocate, Undo
from tests.test_item_state import LENT, _item, _run, _texts
from tests.test_item_state_gone import _item as _gone_item
from tests.test_item_state_move import _parent, _Place
from tests.test_item_state_routes import DEVICE_TODAY, _make


def test_relocate_sets_the_location_and_changes_nothing_else() -> None:
    stub = _Place(_item())

    result = _run(stub, Relocate("loc-b"))

    assert stub.update_calls[0]["parentId"] == "loc-b"
    assert result.message == "Moved to Shelf"
    assert result.undo.before.entity == {"parentId": "loc-a"}
    assert result.undo.after.entity == {"parentId": "loc-b"}


def test_a_lent_item_stays_lent() -> None:
    stub = _Place(_item(**LENT))

    result = _run(stub, Relocate("loc-b"))

    assert _parent(stub) == "loc-b"
    assert _texts(stub.item)["Lent to"] == "Jonas"
    assert result.state.status == "lent"


def test_a_gone_item_stays_gone() -> None:
    stub = _Place(_gone_item())
    _run(stub, Gone("Lost"))

    result = _run(stub, Relocate("loc-b"))

    assert stub.item["archived"] is True
    assert _parent(stub) == "loc-b"
    assert result.state.status == "gone"


def test_relocate_refuses_the_place_it_is_in_and_a_non_location() -> None:
    stub = _Place(_item(**LENT))
    with pytest.raises(HTTPException) as same:
        _run(stub, Relocate("loc-a"))
    with pytest.raises(HTTPException) as not_location:
        _run(stub, Relocate("item-2"))

    assert (same.value.status_code, not_location.value.status_code) == (409, 422)
    assert stub.update_calls == []


def test_undo_puts_it_back() -> None:
    stub = _Place(_item(**LENT))
    moved = _run(stub, Relocate("loc-b"))

    _run(stub, Undo(moved.undo))

    assert _parent(stub) == "loc-a"


def test_relocate_endpoint() -> None:
    client, _ = _make(_item())
    place = _Place(_item())
    client.app.dependency_overrides[get_client] = lambda: place

    response = client.post("/items/item-1/state/relocate", json={"locationId": "loc-b"}, headers=DEVICE_TODAY)

    assert response.status_code == 200
    assert response.json()["message"] == "Moved to Shelf"
    assert client.post("/items/item-1/state/relocate", json={}).status_code == 422
