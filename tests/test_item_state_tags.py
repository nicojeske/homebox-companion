"""The item state service's tag change (spec #44, bulk Add tag / Remove tag)."""

from __future__ import annotations

from typing import Any

import pytest
from fastapi import HTTPException

from server.services.item_state import AddTag, RemoveTag, Undo
from tests.test_item_state import _Homebox, _item, _run, _texts
from tests.test_item_state_routes import DEVICE_TODAY, _make


class _Tagged(_Homebox):
    """Homebox that turns ``tagIds`` into ``tags`` the way a PUT does."""

    async def update_item(self, token: str, item_id: str, item_data: dict[str, Any]) -> dict[str, Any]:
        await super().update_item(token, item_id, item_data)
        self.item = {**self.item, "tags": [{"id": t, "name": t} for t in item_data["tagIds"]]}
        return self.item


def _tag_ids(stub: _Homebox) -> list[str]:
    return [t["id"] for t in stub.item["tags"]]


def test_add_tag_keeps_the_others_and_every_other_field() -> None:
    stub = _Tagged(_item())

    result = _run(stub, AddTag("tag-2"))

    assert stub.update_calls[0]["tagIds"] == ["tag-1", "tag-2"]
    assert stub.update_calls[0]["fields"][:5] == _item()["fields"]
    assert (stub.update_calls[0]["soldTo"], stub.update_calls[0]["parentId"]) == ("Max", "loc-a")
    assert result.message == "Tag added"
    assert result.undo.before.entity == {"tagIds": ["tag-1"]}
    assert result.undo.after.entity == {"tagIds": ["tag-1", "tag-2"]}


def test_remove_tag_leaves_the_others() -> None:
    stub = _Tagged({**_item(), "tags": [{"id": "tag-1"}, {"id": "tag-2"}, {"id": "tag-3"}]})

    result = _run(stub, RemoveTag("tag-2"))

    assert _tag_ids(stub) == ["tag-1", "tag-3"]
    assert result.message == "Tag removed"
    assert result.undo.before.entity == {"tagIds": ["tag-1", "tag-2", "tag-3"]}


def test_add_of_a_carried_tag_and_remove_of_a_missing_one_are_409() -> None:
    stub = _Tagged(_item())

    with pytest.raises(HTTPException) as added:
        _run(stub, AddTag("tag-1"))
    with pytest.raises(HTTPException) as removed:
        _run(stub, RemoveTag("tag-9"))

    assert (added.value.status_code, removed.value.status_code) == (409, 409)
    assert stub.update_calls == []


def test_undo_restores_the_original_tags_even_in_another_order() -> None:
    stub = _Tagged(_item())
    added = _run(stub, AddTag("tag-2"))
    stub.item = {**stub.item, "tags": [{"id": "tag-2"}, {"id": "tag-1"}]}

    _run(stub, Undo(added.undo))

    assert _tag_ids(stub) == ["tag-1"]
    assert _texts(stub.item)["Condition"] == "New"


def test_routes_add_and_remove_a_tag() -> None:
    client, stub = _make(_item())
    stub.__class__ = _Tagged

    added = client.post("/items/item-1/state/add-tag", json={"tagId": "tag-2"}, headers=DEVICE_TODAY)
    removed = client.post("/items/item-1/state/remove-tag", json={"tagId": "tag-1"}, headers=DEVICE_TODAY)

    assert added.json()["undo"]["after"]["entity"] == {"tagIds": ["tag-1", "tag-2"]}
    assert removed.json()["undo"]["after"]["entity"] == {"tagIds": ["tag-2"]}
    assert client.post("/items/item-1/state/add-tag", json={}).status_code == 422
