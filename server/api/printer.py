"""Printer settings: the Next tag number, reserving tag numbers, the roll settings.

See ``server/services/printer_settings.py`` for the rules.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from homebox_companion.core.persistent_settings import RollSettings
from server.services.asset_ids import TAG_NUMBER_MAX
from server.services.printer_settings import (
    MAX_RESERVE,
    ConfirmRequired,
    PrinterSettingsRefused,
    PrinterSettingsService,
    PrinterState,
)

from ..dependencies import get_printer_settings

router = APIRouter()

Printer = Annotated[PrinterSettingsService, Depends(get_printer_settings)]


@router.get("/printer")
async def get_printer(printer: Printer) -> PrinterState:
    """The printer settings with the hint, running-low and ceiling state."""
    return await printer.state()


class NextTagNumberRequest(BaseModel):
    next_tag_number: int = Field(ge=1, le=TAG_NUMBER_MAX)
    confirm: bool = False
    """Confirms a backward move."""


@router.put("/printer/next-tag-number")
async def put_next_tag_number(request: NextTagNumberRequest, printer: Printer) -> PrinterState:
    """Set the Next tag number.

    409 when a first set or a backward move reaches Homebox's highest tag-range asset ID,
    428 when a backward move needs ``confirm``.
    """
    try:
        return await printer.set_next_tag_number(request.next_tag_number, confirm=request.confirm)
    except PrinterSettingsRefused as e:
        raise HTTPException(status_code=409, detail=str(e)) from e
    except ConfirmRequired as e:
        raise HTTPException(status_code=428, detail=str(e)) from e


@router.put("/printer/roll")
async def put_roll(roll: RollSettings, printer: Printer) -> PrinterState:
    """Replace the shared roll settings; 422 for a value outside its range.

    Every device's next print and Test print use them.
    """
    return await printer.set_roll(roll)


class ReserveRequest(BaseModel):
    count: int = Field(ge=1, le=MAX_RESERVE)


class ReserveResponse(BaseModel):
    numbers: list[int]
    """The reserved tag numbers, consecutive."""
    state: PrinterState
    """The printer state after the reservation."""


@router.post("/printer/reserve")
async def post_reserve(request: ReserveRequest, printer: Printer) -> ReserveResponse:
    """Reserve ``count`` consecutive tag numbers for one print.

    409 while the Next tag number is unset or when a number would reach 999-000.
    """
    try:
        numbers, state = await printer.reserve(request.count)
    except PrinterSettingsRefused as e:
        raise HTTPException(status_code=409, detail=str(e)) from e
    return ReserveResponse(numbers=numbers, state=state)
