"""The item state service's Move (spec #40): sets the location, ends a loan, brings a gone item back."""

from __future__ import annotations

from typing import Any

import pytest
from fastapi import HTTPException

from homebox_companion.search import SearchIndex
from server.dependencies import get_client, get_search_index
from server.services.item_state import Gone, Move, Undo
from tests.test_item_state import LENT, _Homebox, _item, _run, _texts
from tests.test_item_state_gone import _item as _gone_item
from tests.test_item_state_routes import DEVICE_TODAY, _make

SHELF = {"id": "loc-b", "name": "Shelf", "entityType": {"isLocation": True}}
GARAGE = {"id": "loc-a", "name": "Garage", "entityType": {"isLocation": True}}
OTHER_ITEM = {"id": "item-2", "name": "Drill", "entityType": {"isLocation": False}}


class _Place(_Homebox):
    """Homebox that knows destinations and applies ``parentId`` the way Homebox does."""

    async def get_item(self, token: str, item_id: str) -> dict[str, Any]:
        return {"loc-a": GARAGE, "loc-b": SHELF, "item-2": OTHER_ITEM}.get(item_id) or await super().get_item(
            token, item_id
        )

    async def update_item(self, token: str, item_id: str, item_data: dict[str, Any]) -> dict[str, Any]:
        parent = {"id": item_data["parentId"], "name": "Shelf" if item_data["parentId"] == "loc-b" else "Garage"}
        await super().update_item(token, item_id, item_data)
        self.item = {**self.item, "parent": parent}
        return self.item


def _built_index() -> SearchIndex:
    """An empty index that needs no refresh."""
    index = SearchIndex("group-1")
    index.complete, index.stale = True, False
    return index


def _parent(stub: _Place) -> str:
    return stub.item["parent"]["id"]


def test_move_sets_the_location_and_names_it() -> None:
    stub = _Place(_item())

    result = _run(stub, Move("loc-b"))

    assert stub.update_calls[0]["parentId"] == "loc-b"
    assert result.message == "Moved to Shelf"
    assert result.undo.before.entity == {"parentId": "loc-a"}
    assert result.undo.after.entity == {"parentId": "loc-b"}
    assert result.state.status == "home"


def test_move_on_a_lent_item_ends_the_loan() -> None:
    stub = _Place(_item(**LENT))

    result = _run(stub, Move("loc-b"))

    assert result.message == "Returned and moved"
    assert not {"Lent to", "Lent since", "Due back"} & _texts(stub.item).keys()
    assert result.state.status == "home"


def test_move_on_a_gone_item_brings_it_back() -> None:
    stub = _Place(_gone_item())
    _run(stub, Gone("Sold", buyer="Max", price=40.0))

    result = _run(stub, Move("loc-b"))

    assert result.message == "Back and moved"
    assert stub.item["archived"] is False
    assert (stub.item["soldTo"], stub.item["soldPrice"]) == ("", 0)
    assert _parent(stub) == "loc-b"
    assert result.state.status == "home"


def test_undo_restores_the_location_and_the_loan() -> None:
    stub = _Place(_item(**LENT))
    moved = _run(stub, Move("loc-b"))

    undone = _run(stub, Undo(moved.undo))

    assert _parent(stub) == "loc-a"
    assert _texts(stub.item)["Lent to"] == "Jonas"
    assert undone.state.status == "lent"


def test_undo_of_a_move_on_a_gone_item_makes_it_gone_again() -> None:
    stub = _Place(_gone_item())
    _run(stub, Gone("Lost"))
    moved = _run(stub, Move("loc-b"))

    _run(stub, Undo(moved.undo))

    assert stub.item["archived"] is True
    assert _parent(stub) == "loc-a"
    assert _texts(stub.item)["Gone reason"] == "Lost"


def test_move_refuses_the_current_location() -> None:
    stub = _Place(_item())
    with pytest.raises(HTTPException) as same:
        _run(stub, Move("loc-a"))

    assert same.value.status_code == 409
    assert stub.update_calls == []


class _Containers(_Place):
    """The other item (``item-2``, a drill case) and where it sits."""

    def __init__(self, item: dict[str, Any], *, above_case: list[str] | None = None, gone: bool = False) -> None:
        super().__init__(item)
        self.above_case = above_case or ["loc-a"]
        self.case = {**OTHER_ITEM, "archived": gone}

    async def get_item(self, token: str, item_id: str) -> dict[str, Any]:
        return self.case if item_id == "item-2" else await super().get_item(token, item_id)

    async def get_item_path(self, token: str, item_id: str) -> list[dict[str, Any]]:
        above = self.above_case if item_id == "item-2" else []
        return [{"id": i, "name": i} for i in [*above, item_id]]


def test_move_into_a_container_item() -> None:
    stub = _Containers(_item())

    result = _run(stub, Move("item-2"))

    assert stub.update_calls[0]["parentId"] == "item-2"
    assert result.message == "Moved to Drill"


@pytest.mark.parametrize(
    ("destination", "stub"),
    [
        ("item-1", _Containers(_item())),
        ("item-2", _Containers(_item(), above_case=["loc-a", "item-1"])),
        ("item-2", _Containers(_item(), above_case=["loc-a", "item-1", "item-3"])),
        ("item-2", _Containers(_item(), gone=True)),
    ],
    ids=["itself", "a child", "deeper inside", "a gone item"],
)
def test_move_refuses_a_container_that_cannot_take_the_item(destination: str, stub: _Containers) -> None:
    with pytest.raises(HTTPException) as refused:
        _run(stub, Move(destination))

    assert refused.value.status_code == 422
    assert stub.update_calls == []


def test_undo_does_not_put_an_item_back_into_something_that_is_inside_it_now() -> None:
    stub = _Containers(_item())
    stub.item = {**stub.item, "parent": {"id": "item-2", "name": "Drill"}}
    moved = _run(stub, Move("loc-b"))
    stub.above_case = ["loc-b", "item-1"]  # the case has gone into the item meanwhile

    with pytest.raises(HTTPException) as refused:
        _run(stub, Undo(moved.undo, force=True))

    assert refused.value.status_code == 409
    assert len(stub.update_calls) == 1


def test_move_to_where_a_lent_item_sits_ends_the_loan() -> None:
    stub = _Place(_item(**LENT))

    result = _run(stub, Move("loc-a"))

    assert result.message == "Returned"
    assert not {"Lent to", "Lent since", "Due back"} & _texts(stub.item).keys()
    assert _parent(stub) == "loc-a"
    assert result.state.status == "home"


def test_move_to_where_a_gone_item_sits_brings_it_back() -> None:
    stub = _Place(_gone_item())
    _run(stub, Gone("Lost"))

    result = _run(stub, Move("loc-a"))

    assert result.message == "Not gone after all"
    assert stub.item["archived"] is False
    assert _parent(stub) == "loc-a"
    assert result.state.status == "home"


def test_move_endpoint() -> None:
    client, _ = _make(_item())
    place = _Place(_item())
    client.app.dependency_overrides[get_client] = lambda: place
    client.app.dependency_overrides[get_search_index] = lambda: _built_index()

    response = client.post("/items/item-1/state/move", json={"locationId": "loc-b"}, headers=DEVICE_TODAY)

    assert response.status_code == 200
    assert response.json()["message"] == "Moved to Shelf"
    assert client.post("/items/item-1/state/move", json={"location": "x"}).status_code == 422
