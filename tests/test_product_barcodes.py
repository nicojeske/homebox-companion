"""Product barcodes: normalising codes on the way in, and writing the ``Barcode`` field.

Codes are stored and matched as GTIN-13: UPC-A gets a leading zero, UPC-E is expanded to
UPC-A first; EAN-8 stays 8 digits. Anything without a valid check digit is not a product
barcode. Expected values are worked by hand from the GS1 check-digit rule.
"""

from __future__ import annotations

import pytest

from server.services.product_barcodes import merge_barcode_field, normalize_product_barcode


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("4006381333931", "4006381333931"),  # EAN-13 (Stabilo Point 88)
        (" 4006381333931\n", "4006381333931"),  # scanner whitespace
        ("036000291452", "0036000291452"),  # UPC-A, zero-prefixed
        ("04252614", "0042100005264"),  # UPC-E (last digit 1) -> UPC-A 042100005264
        ("96385074", "96385074"),  # EAN-8 stays 8 digits
    ],
)
def test_valid_codes_normalise_to_gtin13_or_ean8(raw: str, expected: str) -> None:
    assert normalize_product_barcode(raw) == expected


@pytest.mark.parametrize(
    "raw",
    [
        "4006381333932",  # EAN-13, wrong check digit
        "036000291453",  # UPC-A, wrong check digit
        "96385075",  # 8 digits valid neither as EAN-8 nor as UPC-E
        "400638133393",  # 12 digits, wrong check digit
        "40063813339310",  # 14 digits
        "a1281",  # an asset ID
        "",
        "4006-381333931",
    ],
)
def test_anything_else_is_not_a_product_barcode(raw: str) -> None:
    assert normalize_product_barcode(raw) is None


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        # UPC-E 0 d1..d6 c expands by its last digit d6 (worked by hand, check digit on UPC-A):
        ("01234505", "0012000003455"),  # d6 0-2: d1 d2 d6 0 0 + 0 0 d3 d4 d5 -> 012000003455
        ("01234531", "0012300000451"),  # d6 3: d1 d2 d3 0 0 + 0 0 0 d4 d5 -> 012300000451
        ("01234543", "0012340000053"),  # d6 4: d1..d4 0 + 0 0 0 0 d5 -> 012340000053
    ],
)
def test_upc_e_expands_by_its_last_digit(raw: str, expected: str) -> None:
    assert normalize_product_barcode(raw) == expected


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("01234572", "0012345000072"),  # UPC-A 012345000072; "0123457" + 2 also checks as EAN-8
        ("11234579", "0112345000079"),  # UPC-A 112345000079; "1123457" + 9 also checks as EAN-8
    ],
)
def test_eight_digits_valid_both_ways_read_as_upc_e(raw: str, expected: str) -> None:
    # Same rule as the frontend's parser (frontend/src/lib/utils/scanCode.ts): a valid
    # UPC-E wins over EAN-8, since EAN-8s starting with 0 or 1 are practically unused.
    assert normalize_product_barcode(raw) == expected


def test_eight_digits_starting_with_0_valid_only_as_ean8_stay_ean8() -> None:
    assert normalize_product_barcode("01234503") == "01234503"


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
