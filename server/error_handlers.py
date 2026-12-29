"""Every error the app did not word itself becomes one plain sentence in ``detail``; the technical
detail goes to the log. ``HomeboxCompanionError`` has its own handler (``server/app.py``)."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

import httpx
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from loguru import logger

from homebox_companion.core.messages import plain_reason

FIELD_LABELS = {
    "name": "Name",
    "quantity": "Quantity",
    "description": "Description",
    "manufacturer": "Manufacturer",
    "modelNumber": "Model",
    "serialNumber": "Serial",
    "purchasePrice": "Price",
    "purchaseFrom": "Purchased from",
    "notes": "Notes",
    "barcode": "Product barcode",
    "assetId": "Asset tag",
}
"""The form's label of each request key."""


def validation_sentence(errors: Sequence[Any]) -> str:
    """The first of pydantic's errors, naming the field as the form does."""
    error = errors[0] if errors else {}
    loc = error.get("loc") or ()
    label = FIELD_LABELS.get(str(loc[-1])) if loc else None
    kind = error.get("type")
    limit = (error.get("ctx") or {}).get("limit") or (error.get("ctx") or {}).get("max_length")
    if label and kind in ("too_long", "string_too_long") and limit:
        return f"{label} is too long ({limit} characters at most)"
    if label:
        return f"{label} is missing" if kind == "missing" else f"{label} is not valid"
    if kind == "value_error":
        return str(error.get("msg", "")).removeprefix("Value error, ")
    return "The request was not understood"


def register_plain_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(RequestValidationError)
    async def invalid_request(request: Request, exc: RequestValidationError) -> JSONResponse:
        logger.warning(f"Invalid request to {request.url.path}: {exc.errors()}")
        return JSONResponse(status_code=422, content={"detail": validation_sentence(exc.errors())})

    @app.exception_handler(httpx.TransportError)
    async def transport_error(request: Request, exc: httpx.TransportError) -> JSONResponse:
        logger.warning(f"{type(exc).__name__} while handling {request.url.path}: {exc}")
        return JSONResponse(status_code=503, content={"detail": plain_reason(exc)})

    @app.exception_handler(Exception)
    async def unexpected_error(request: Request, exc: Exception) -> JSONResponse:
        logger.opt(exception=exc).error(f"Unhandled error at {request.url.path}")
        return JSONResponse(status_code=500, content={"detail": "Something went wrong on the server"})
