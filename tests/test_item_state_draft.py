"""The item state service's FromDraft (spec #42, Update this item): a Quick-add draft's values on an existing item."""

from __future__ import annotations

from typing import Any

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from server.services.asset_id_reader import AssetIdHolder
from server.services.item_state import FromDraft, Gone, Undo
from tests.test_item_state import LENT, _item, _run, _texts
from tests.test_item_state_gone import _item as _gone_item
from tests.test_item_state_move import _parent, _Place
from tests.test_items_update import _StubAssetIdReader

BLANK = {
    "description": "",
    "manufacturer": "",
    "modelNumber": "",
    "serialNumber": "",
    "purchasePrice": 0,
    "purchaseFrom": "",
    "notes": "",
}
DRAFT = {
    "description": "Draft description",
    "manufacturer": "Draft maker",
    "modelNumber": "D-1",
    "serialNumber": "S-9",
    "purchasePrice": 12.5,
    "purchaseFrom": "Draft shop",
    "notes": "Draft notes",
}


def _untagged(**changes: Any) -> dict[str, Any]:
    return {**_item(), "assetId": "1000-005", **changes}


def test_it_fills_only_what_is_empty_and_never_overwrites() -> None:
    stub = _Place(_untagged(**{**BLANK, "manufacturer": "Acme", "modelNumber": "M-100"}))

    result = _run(stub, FromDraft(values=DRAFT))

    assert stub.item["manufacturer"] == "Acme"
    assert stub.item["modelNumber"] == "M-100"
    assert stub.item["serialNumber"] == "S-9"
    assert stub.item["purchasePrice"] == 12.5
    assert stub.item["notes"] == "Draft notes"
    assert result.undo.after.entity.keys() == {"description", "serialNumber", "purchasePrice", "purchaseFrom", "notes"}


def test_the_barcode_fills_an_empty_barcode_field_only() -> None:
    plain = _item()
    plain["fields"] = [f for f in plain["fields"] if f["name"] != "Barcode"]
    stub = _Place({**plain, **BLANK})

    _run(stub, FromDraft(barcode="4006381333931"))
    assert _texts(stub.item)["Barcode"] == "4006381333931"

    held = _Place({**_item(), **BLANK})
    with pytest.raises(HTTPException) as refused:
        _run(held, FromDraft(barcode="5000112548167"))
    assert refused.value.status_code == 409
    assert held.update_calls == []


def test_the_tag_goes_on_an_untagged_item_but_never_replaces_a_tag() -> None:
    stub = _Place(_untagged())
    _run(stub, FromDraft(asset_id="000-312"))
    assert stub.item["assetId"] == "000-312"

    tagged = _Place({**_item(), "assetId": "000-001", **BLANK})
    _run(tagged, FromDraft(values={"serialNumber": "S-9"}, asset_id="000-312"))
    assert tagged.item["assetId"] == "000-001"


def test_a_move_on_a_lent_item_returns_and_moves_it() -> None:
    stub = _Place(_untagged(**BLANK, fields=_item(**LENT)["fields"]))

    result = _run(stub, FromDraft(values={"serialNumber": "S-9"}, location_id="loc-b"))

    assert result.message == "Updated from your draft"
    assert _parent(stub) == "loc-b"
    assert not {"Lent to", "Lent since", "Due back"} & _texts(stub.item).keys()
    assert result.state.status == "home"


def test_a_move_on_a_gone_item_brings_it_back_and_the_same_place_just_brings_it_back() -> None:
    gone = _Place(_gone_item())
    _run(gone, Gone("Lost"))
    _run(gone, FromDraft(location_id="loc-b"))
    assert gone.item["archived"] is False
    assert _parent(gone) == "loc-b"

    same = _Place(_gone_item())
    _run(same, Gone("Lost"))
    result = _run(same, FromDraft(location_id="loc-a"))
    assert same.item["archived"] is False
    assert result.state.status == "home"


def test_the_same_location_at_home_writes_nothing_and_an_empty_draft_is_a_conflict() -> None:
    stub = _Place(_untagged(**BLANK))

    with pytest.raises(HTTPException) as nothing:
        _run(stub, FromDraft(location_id="loc-a"))

    assert nothing.value.status_code == 409
    assert stub.update_calls == []


def test_undo_puts_fields_asset_id_barcode_and_place_back() -> None:
    plain = _untagged(**BLANK)
    plain["fields"] = [f for f in plain["fields"] if f["name"] != "Barcode"]
    stub = _Place(plain)
    done = _run(stub, FromDraft(values=DRAFT, asset_id="000-312", barcode="4006381333931", location_id="loc-b"))
    assert stub.item["serialNumber"] == "S-9"

    _run(stub, Undo(done.undo))

    assert (stub.item["serialNumber"], stub.item["assetId"], stub.item["purchasePrice"]) == ("", "1000-005", 0)
    assert "Barcode" not in _texts(stub.item)
    assert _parent(stub) == "loc-a"


def test_undo_refuses_when_the_item_changed_since() -> None:
    stub = _Place(_untagged(**BLANK))
    done = _run(stub, FromDraft(values={"serialNumber": "S-9"}))
    stub.item = {**stub.item, "serialNumber": "edited"}

    with pytest.raises(HTTPException) as changed:
        _run(stub, Undo(done.undo))

    assert changed.value.status_code == 409


def _make(item: dict[str, Any], holders: dict[int, AssetIdHolder] | None = None) -> tuple[TestClient, _Place]:
    from server.api import item_state as module
    from server.dependencies import get_asset_id_reader, get_client, get_token

    stub = _Place(item)
    app = FastAPI()
    app.include_router(module.router)
    app.dependency_overrides[get_client] = lambda: stub
    app.dependency_overrides[get_token] = lambda: "t"
    app.dependency_overrides[get_asset_id_reader] = lambda: _StubAssetIdReader(holders)
    return TestClient(app), stub


def test_the_route_updates_and_answers_with_a_snapshot_the_undo_route_takes() -> None:
    client, stub = _make(_untagged(**BLANK))

    done = client.post(
        "/items/item-1/state/from-draft",
        json={"values": {"serialNumber": "S-9"}, "assetId": "a312", "locationId": "loc-b"},
    )

    assert done.status_code == 200
    assert (stub.item["serialNumber"], stub.item["assetId"], _parent(stub)) == ("S-9", "000-312", "loc-b")
    undone = client.post("/items/item-1/state/undo", json=done.json()["undo"])
    assert undone.status_code == 200
    assert (stub.item["serialNumber"], _parent(stub)) == ("", "loc-a")


def test_the_route_refuses_a_held_asset_id_a_bad_barcode_and_unknown_keys() -> None:
    holder = AssetIdHolder(id="other", name="Saw", is_location=False)
    client, stub = _make(_untagged(), {312: holder})
    url = "/items/item-1/state/from-draft"

    assert client.post(url, json={"assetId": "000-312"}).status_code == 422
    assert client.post(url, json={"assetId": "999-000"}).status_code == 422
    assert client.post(url, json={"barcode": "nope"}).status_code == 422
    assert client.post(url, json={"values": {"name": "Other"}}).status_code == 422
    assert stub.update_calls == []


def test_forced_undo_writes_the_snapshot_back_though_the_item_changed_since() -> None:
    stub = _Place(_untagged(**BLANK))
    done = _run(stub, FromDraft(values={"serialNumber": "S-9"}))
    stub.item = {**stub.item, "serialNumber": "edited"}

    _run(stub, Undo(done.undo, force=True))

    assert stub.item["serialNumber"] == ""


def test_the_undo_route_forces_only_when_asked() -> None:
    client, stub = _make(_untagged(**BLANK))
    done = client.post("/items/item-1/state/from-draft", json={"values": {"serialNumber": "S-9"}})
    stub.item = {**stub.item, "serialNumber": "edited"}

    assert client.post("/items/item-1/state/undo", json=done.json()["undo"]).status_code == 409
    forced = client.post("/items/item-1/state/undo?force=true", json=done.json()["undo"])

    assert forced.status_code == 200
    assert stub.item["serialNumber"] == ""
