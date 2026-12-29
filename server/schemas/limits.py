"""The longest text Homebox takes per item field (0.26.1). Its database columns count UTF-8
bytes; Purchased from has only the API's limit, which counts characters. Mirrored by
``FIELD_MAX_LENGTH`` in ``frontend/src/lib/workflows/quickAddForm.svelte.ts``."""

from __future__ import annotations

from typing import Annotated

from pydantic import AfterValidator, Field
from pydantic_core import PydanticCustomError

CUSTOM_FIELD_MAX_BYTES = 500


def _max_bytes(limit: int) -> AfterValidator:
    def check(value: str) -> str:
        if len(value.encode()) > limit:
            raise PydanticCustomError("too_long", "at most {limit} characters", {"limit": limit})
        return value

    return AfterValidator(check)


Name = Annotated[str, _max_bytes(255)]
ShortText = Annotated[str, _max_bytes(255)]
"""Manufacturer, Model, Serial."""
LongText = Annotated[str, _max_bytes(1000)]
"""Description, Notes."""
PurchaseFrom = Annotated[str, Field(max_length=255)]


def clip_bytes(value: str, limit: int) -> str:
    return value.encode()[:limit].decode(errors="ignore")
