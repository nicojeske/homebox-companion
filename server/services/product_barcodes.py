"""Product barcodes (spec #39): the codes and the ``Barcode`` custom field.

A product barcode is a manufacturer's EAN/UPC (GLOSSARY.md), shared by every unit of a
product. The companion keeps it on the item in a text custom field named ``Barcode``
and matches on it exactly, so every code is normalised the same way on the way in:

- EAN-13 stays as it is.
- UPC-A (12 digits) gets a leading zero: GTIN-13.
- UPC-E (8 digits, number system 0 or 1) is expanded to UPC-A first, then zero-prefixed.
- EAN-8 stays 8 digits.

Every form must carry a valid GS1 check digit (UPC-E's is checked on its UPC-A
expansion). Eight digits can be valid both as EAN-8 and as UPC-E: a valid UPC-E wins,
as in the frontend's parser (``frontend/src/lib/utils/scanCode.ts``), since EAN-8s
starting with 0 or 1 are practically unused.
"""

from __future__ import annotations

from typing import Any

from fastapi import HTTPException

from server.services.item_fields import merge_custom_fields

__all__ = [
    "BARCODE_FIELD",
    "DUE_BACK_FIELD",
    "GONE_DATE_FIELD",
    "GONE_REASON_FIELD",
    "LENT_SINCE_FIELD",
    "LENT_TO_FIELD",
    "STATE_FIELDS",
    "merge_barcode_field",
    "normalize_product_barcode",
]

BARCODE_FIELD = "Barcode"
"""The item's text custom field holding its product barcode (GTIN-13, or EAN-8)."""

# The companion's item state (spec #40, States in Homebox): text custom fields on the Homebox
# item, dates as ``YYYY-MM-DD``. Mirrored in ``frontend/src/lib/utils/companionFields.ts``.
LENT_TO_FIELD = "Lent to"
LENT_SINCE_FIELD = "Lent since"
DUE_BACK_FIELD = "Due back"
GONE_REASON_FIELD = "Gone reason"
GONE_DATE_FIELD = "Gone date"
STATE_FIELDS = (LENT_TO_FIELD, LENT_SINCE_FIELD, DUE_BACK_FIELD, GONE_REASON_FIELD, GONE_DATE_FIELD)
"""Every state field. The item page shows them on the status card, never as Details rows."""


def _check_digit_ok(digits: str) -> bool:
    """GS1 check digit: weights 3 and 1 alternate from the rightmost data digit."""
    body, check = digits[:-1], int(digits[-1])
    total = sum(int(d) * (3 if i % 2 == 0 else 1) for i, d in enumerate(reversed(body)))
    return (10 - total % 10) % 10 == check


def _upc_e_to_upc_a(code: str) -> str | None:
    """Expand an 8-digit UPC-E (number system, six digits, check digit) to UPC-A."""
    number_system, d, check = code[0], code[1:7], code[7]
    if number_system not in "01":
        return None
    last = d[5]
    if last in "012":
        body = d[0:2] + last + "0000" + d[2:5]
    elif last == "3":
        body = d[0:3] + "00000" + d[3:5]
    elif last == "4":
        body = d[0:4] + "00000" + d[4]
    else:
        body = d[0:5] + "0000" + last
    upc_a = number_system + body + check
    return upc_a if _check_digit_ok(upc_a) else None


def normalize_product_barcode(raw: str) -> str | None:
    """The GTIN-13 (or EAN-8) for a scanned or typed code, or ``None`` if it is not one."""
    code = raw.strip()
    if not code.isascii() or not code.isdigit():
        return None
    if len(code) == 13:
        return code if _check_digit_ok(code) else None
    if len(code) == 12:
        return "0" + code if _check_digit_ok(code) else None
    if len(code) == 8:
        upc_a = _upc_e_to_upc_a(code)
        if upc_a is not None:
            return "0" + upc_a
        return code if _check_digit_ok(code) else None
    return None


def merge_barcode_field(fields: list[dict[str, Any]] | None, code: str | None) -> list[dict[str, Any]]:
    """The item's ``fields`` list with its ``Barcode`` set to ``code`` (or removed for ``None``).

    Every other field keeps its id and values, and an existing ``Barcode`` entry keeps
    its id, because Homebox deletes fields missing from a PUT. Send the result as the
    whole ``fields`` of a GET-merge-PUT. ``code`` is normalised first; anything that is
    not a product barcode raises ``ValueError``.
    """
    if code is None:
        return merge_custom_fields(fields, {BARCODE_FIELD: None})
    normalized = normalize_product_barcode(code)
    if normalized is None:
        raise ValueError(f"{code!r} is not a product barcode")
    return merge_custom_fields(fields, {BARCODE_FIELD: normalized})


def normalized_or_422(code: str) -> str:
    """The normalised barcode for a route, or a 422 when ``code`` is not a product barcode."""
    normalized = normalize_product_barcode(code)
    if normalized is None:
        raise HTTPException(status_code=422, detail=f"{code!r} is not a product barcode")
    return normalized
