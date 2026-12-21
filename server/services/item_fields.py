"""Homebox custom fields on an item: merging changes into the list a PUT sends back.

Homebox's ``PUT /entities/{id}`` is a full replace, and it deletes every existing
custom field whose ``id`` is missing from the payload (homebox-upkeep-api research,
``repo_entities.go``). So every write of a custom field starts from the item's current
``fields`` list as Homebox returned it and changes only the named entries.
"""

from __future__ import annotations

from typing import Any


def merge_custom_fields(
    baseline_fields: list[dict[str, Any]] | None,
    changes: dict[str, str | None] | None,
) -> list[dict[str, Any]]:
    """Merge a partial {display_name: value} overlay onto Homebox's raw 'fields' list.

    - `changes` is None → the baseline is returned verbatim (untouched, including
      non-text fields' numberValue/booleanValue/id — never rebuilt through
      HomeboxItemField, which would downgrade them to type="text").
    - A name matching an existing entry → only its textValue is updated, the rest
      of that entry (id, type, other typed values) is preserved.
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
            existing["textValue"] = value
        else:
            from homebox_companion.tools.vision.models import HomeboxItemField

            result.append(HomeboxItemField(name=name, textValue=value).model_dump(by_alias=True))
    return result
