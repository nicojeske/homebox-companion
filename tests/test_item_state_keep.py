"""The item state service's Keep (spec #45, ticket #158): the duplicate keep's one write on the kept item."""

from __future__ import annotations

from server.services.item_state import Keep
from tests.test_item_state import LENT, _Homebox, _item, _run, _texts
from tests.test_item_state_tags import _tag_ids, _Tagged

BLANK = {"manufacturer": "", "modelNumber": "", "notes": ""}


def test_it_fills_empty_values_and_takes_over_the_marked_ones() -> None:
    stub = _Homebox({**_item(), **BLANK, "description": "Old words"})

    result = _run(
        stub,
        Keep(
            fills={"manufacturer": "Bosch", "description": "Not used: not empty"},
            takes={"name": "Cordless drill 18V", "description": "New words"},
        ),
    )

    payload = stub.update_calls[0]
    assert payload["manufacturer"] == "Bosch"
    assert payload["name"] == "Cordless drill 18V"
    assert payload["description"] == "New words"
    assert payload["modelNumber"] == ""
    assert result.message == "Kept"


def test_custom_fields_fill_or_take_and_the_others_keep_their_ids() -> None:
    stub = _Homebox(_item())

    _run(stub, Keep(field_fills={"Barcode": "9999", "Colour": "green"}, field_takes={"Condition": "Used"}))

    texts = _texts(stub.item)
    assert texts["Barcode"] == "4006381333931", "filled only where empty"
    assert texts["Colour"] == "green"
    assert texts["Condition"] == "Used"
    assert stub.update_calls[0]["fields"][1]["id"] == "f2"


def test_a_loan_taken_over_comes_as_its_fields() -> None:
    stub = _Homebox(_item())

    _run(stub, Keep(field_fills=dict(LENT)))

    assert _texts(stub.item)["Lent to"] == "Jonas"


def test_tags_are_the_union_and_the_asset_id_and_location_are_written() -> None:
    stub = _Tagged(_item())

    result = _run(stub, Keep(add_tag_ids=["tag-1", "tag-2"], asset_id="000-044", takes={"parentId": "loc-b"}))

    assert _tag_ids(stub) == ["tag-1", "tag-2"]
    assert stub.update_calls[0]["assetId"] == "000-044"
    assert stub.update_calls[0]["parentId"] == "loc-b"
    assert result.undo.after.entity["assetId"] == "000-044"
