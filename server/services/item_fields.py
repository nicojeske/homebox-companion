"""Homebox custom fields on an item: merging changes into the list a PUT sends back.

Homebox's ``PUT /entities/{id}`` is a full replace, and it deletes every existing
custom field whose ``id`` is missing from the payload (homebox-upkeep-api research,
``repo_entities.go``). So every write of a custom field starts from the item's current
``fields`` list as Homebox returned it and changes only the named entries.

The item page shows and edits every custom field as text (spec #40, Details): a number
field (an integer in Homebox) reads "18", a boolean "Yes" / "No", and a saved text is written back into the
field's own typed value (``numberValue`` / ``booleanValue``), keeping its id and type.
"""

from __future__ import annotations

import math
from typing import Any

from fastapi import HTTPException

_YES = "Yes"
_NO = "No"


def field_text(entry: dict[str, Any]) -> str:
    """A custom field's value as the item page shows it, whatever its type."""
    match entry.get("type"):
        case "number":
            number = entry.get("numberValue") or 0
            return str(int(number)) if float(number).is_integer() else str(number)  # Homebox: int
        case "boolean":
            return _YES if entry.get("booleanValue") else _NO
        case _:
            return entry.get("textValue") or ""


def _set_value(entry: dict[str, Any], value: str) -> None:
    """Write ``value`` (text) into the entry's own typed value; 422 when the type can't hold it."""
    name = entry.get("name")
    match entry.get("type"):
        case "number":
            try:
                number = float(value.strip().replace(",", "."))
            except ValueError:
                number = math.nan
            if not math.isfinite(number):
                raise HTTPException(status_code=422, detail=f"{name} takes a number, like 12.")
            # Homebox keeps a number field as an integer (a PUT with 2.5 fails with a 500).
            if not number.is_integer():
                raise HTTPException(status_code=422, detail=f"{name} takes a whole number, like 12.")
            entry["numberValue"] = int(number)
        case "boolean":
            answer = value.strip().casefold()
            if answer not in (_YES.casefold(), _NO.casefold(), "true", "false"):
                raise HTTPException(status_code=422, detail=f"{name} takes Yes or No.")
            entry["booleanValue"] = answer in (_YES.casefold(), "true")
        case _:
            entry["textValue"] = value


def merge_custom_fields(
    baseline_fields: list[dict[str, Any]] | None,
    changes: dict[str, str | None] | None,
) -> list[dict[str, Any]]:
    """Merge a partial {display_name: value} overlay onto Homebox's raw 'fields' list.

    - `changes` is None → the baseline is returned verbatim (untouched, including
      non-text fields' numberValue/booleanValue/id — never rebuilt through
      HomeboxItemField, which would downgrade them to type="text").
    - A name matching an existing entry → only its value is updated (textValue, or for
      a number / boolean field its numberValue / booleanValue, parsed from the text;
      422 when it doesn't parse), the rest of that entry (id, type) is preserved.
    - A name with no existing entry → appended as a new text field.
    - A None or empty-string value → that entry is dropped.
    - Baseline entries whose name isn't mentioned in `changes` are left untouched,
      which is what keeps fields outside the app's known custom-field definitions
      from being silently dropped.
    """
    baseline = list(baseline_fields or [])
    if changes is None:
        return baseline

    result = [dict(entry) for entry in baseline]
    for name, value in changes.items():
        existing = next((entry for entry in result if entry.get("name") == name), None)
        if not value:
            if existing is not None:
                result.remove(existing)
            continue
        if existing is not None:
            _set_value(existing, value)
        else:
            from homebox_companion.tools.vision.models import HomeboxItemField

            result.append(HomeboxItemField(name=name, textValue=value).model_dump(by_alias=True))
    return result
