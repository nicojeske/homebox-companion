"""Product barcodes: normalising codes on the way in, and writing the ``Barcode`` field.

Codes are stored and matched as GTIN-13: UPC-A gets a leading zero, UPC-E is expanded to
UPC-A first; EAN-8 stays 8 digits. Anything without a valid check digit is not a product
barcode. Expected values are worked by hand from the GS1 check-digit rule.

The normalisation cases live in ``frontend/src/lib/utils/barcodeCases.json`` and are shared
with the frontend's ``scanCode.test.ts``, so the server and the scan parser cannot drift apart.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from server.services.product_barcodes import merge_barcode_field, normalize_product_barcode

_CASES = json.loads(
    (Path(__file__).resolve().parents[1] / "frontend/src/lib/utils/barcodeCases.json").read_text(encoding="utf-8")
)


@pytest.mark.parametrize(
    ("raw", "expected"),
    [(case["input"], case["gtin"]) for case in _CASES["normalise"]],
    ids=[case["note"] for case in _CASES["normalise"]],
)
def test_valid_codes_normalise_to_gtin13_or_ean8(raw: str, expected: str) -> None:
    # A valid UPC-E wins over EAN-8 (EAN-8s starting with 0 or 1 are practically unused).
    assert normalize_product_barcode(raw) == expected


@pytest.mark.parametrize(
    "raw",
    [case["input"] for case in _CASES["notBarcode"]],
    ids=[case["note"] for case in _CASES["notBarcode"]],
)
def test_anything_else_is_not_a_product_barcode(raw: str) -> None:
    assert normalize_product_barcode(raw) is None


# Fields as Homebox 0.26.1 returns them on GET /entities/{id} (observed in
# tests/test_barcode_live.py): every entry carries its id and all three typed values.
OTHER_TEXT = {
    "id": "f-colour",
    "type": "text",
    "name": "Colour",
    "textValue": "Azure",
    "numberValue": 0,
    "booleanValue": False,
}
OTHER_NUMBER = {
    "id": "f-pack",
    "type": "number",
    "name": "Pack size",
    "textValue": "",
    "numberValue": 5,
    "booleanValue": False,
}
OTHER_BOOLEAN = {
    "id": "f-gift",
    "type": "boolean",
    "name": "Gift",
    "textValue": "",
    "numberValue": 0,
    "booleanValue": True,
}


def test_merge_adds_a_barcode_text_field_and_keeps_every_other_field_as_it_was() -> None:
    fields = [OTHER_TEXT, OTHER_NUMBER, OTHER_BOOLEAN]

    merged = merge_barcode_field(fields, "4006381333931")

    assert merged == [
        OTHER_TEXT,
        OTHER_NUMBER,
        OTHER_BOOLEAN,
        {"name": "Barcode", "type": "text", "textValue": "4006381333931"},
    ]


def test_merge_replaces_an_existing_barcode_keeping_its_field_id() -> None:
    old = {
        "id": "f-barcode",
        "type": "text",
        "name": "Barcode",
        "textValue": "0036000291452",
        "numberValue": 0,
        "booleanValue": False,
    }

    merged = merge_barcode_field([OTHER_TEXT, old], "4006381333931")

    assert merged == [OTHER_TEXT, {**old, "textValue": "4006381333931"}]
    assert old["textValue"] == "0036000291452"  # the caller's list is not changed


def test_merge_with_none_removes_the_barcode_field_only() -> None:
    old = {"id": "f-barcode", "type": "text", "name": "Barcode", "textValue": "4006381333931"}

    assert merge_barcode_field([old, OTHER_NUMBER], None) == [OTHER_NUMBER]


def test_merge_normalises_the_code_and_refuses_anything_else() -> None:
    assert merge_barcode_field(None, "036000291452") == [
        {"name": "Barcode", "type": "text", "textValue": "0036000291452"}
    ]
    with pytest.raises(ValueError, match="not a product barcode"):
        merge_barcode_field([], "a1281")
