"""Custom fields of other types (number, boolean) shown and saved as text (spec #40, Details)."""

from __future__ import annotations

import pytest
from fastapi import HTTPException

from server.services.item_fields import field_text, merge_custom_fields

VOLTAGE = {"id": "f1", "type": "number", "name": "Voltage", "textValue": "", "numberValue": 18, "booleanValue": False}
CORDLESS = {"id": "f2", "type": "boolean", "name": "Cordless", "textValue": "", "numberValue": 0, "booleanValue": True}
COLOR = {"id": "f3", "type": "text", "name": "Color", "textValue": "Teal", "numberValue": 0, "booleanValue": False}


@pytest.mark.parametrize(
    ("entry", "text"),
    [
        (COLOR, "Teal"),
        (VOLTAGE, "18"),
        ({**VOLTAGE, "numberValue": 0}, "0"),
        (CORDLESS, "Yes"),
        ({**CORDLESS, "booleanValue": False}, "No"),
        ({"type": "text", "name": "Empty"}, ""),
    ],
)
def test_field_text_reads_every_type_as_text(entry, text):
    assert field_text(entry) == text


def test_a_number_field_saves_its_number_and_keeps_its_id_and_type():
    fields = merge_custom_fields([VOLTAGE, COLOR], {"Voltage": "24"})

    assert fields[0] == {**VOLTAGE, "numberValue": 24}
    assert fields[1] == COLOR


def test_a_number_field_takes_a_whole_number_written_with_a_decimal_part_of_zero():
    assert merge_custom_fields([VOLTAGE], {"Voltage": "12,0"})[0]["numberValue"] == 12


def test_a_boolean_field_saves_yes_and_no():
    assert merge_custom_fields([CORDLESS], {"Cordless": "No"})[0] == {**CORDLESS, "booleanValue": False}
    assert merge_custom_fields([{**CORDLESS, "booleanValue": False}], {"Cordless": "yes"})[0] == CORDLESS


@pytest.mark.parametrize(
    ("entry", "value", "message"),
    [
        (VOLTAGE, "eighteen", "Voltage takes a number, like 12."),
        (VOLTAGE, "inf", "Voltage takes a number, like 12."),
        # Homebox keeps a number field as an integer: 2.5 makes its PUT fail with a 500.
        (VOLTAGE, "2.5", "Voltage takes a whole number, like 12."),
        (CORDLESS, "maybe", "Cordless takes Yes or No."),
    ],
)
def test_a_value_the_type_cannot_hold_is_refused(entry, value, message):
    with pytest.raises(HTTPException) as refused:
        merge_custom_fields([entry], {entry["name"]: value})

    assert refused.value.status_code == 422
    assert refused.value.detail == message


def test_clearing_a_number_or_boolean_field_drops_it():
    assert merge_custom_fields([VOLTAGE, CORDLESS, COLOR], {"Voltage": None, "Cordless": ""}) == [COLOR]
