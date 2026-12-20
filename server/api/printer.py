"""Printer settings: the Next tag number, reserving tag numbers, the roll settings.

See ``server/services/printer_settings.py`` for the rules.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from homebox_companion.core.persistent_settings import RollSettings
from server.services.asset_id_reader import AssetIdReader
from server.services.asset_ids import TAG_NUMBER_MAX
from server.services.printer_settings import (
    MAX_RESERVE,
    CeilingCheck,
    ConfirmRequired,
    PrinterSettingsRefused,
    PrinterState,
    get_ceiling_check,
    read_state,
    reserve,
    set_next_tag_number,
    set_roll,
)

from ..dependencies import get_asset_id_reader, get_token

router = APIRouter()

Token = Annotated[str, Depends(get_token)]
Reader = Annotated[AssetIdReader, Depends(get_asset_id_reader)]
Ceiling = Annotated[CeilingCheck, Depends(get_ceiling_check)]


class PrinterStateResponse(BaseModel):
    next_tag_number: int | None
    is_set: bool
    hint: int | None
    running_low: bool
    ceiling_warning: bool
    highest_asset_id: int | None
    roll: RollSettings


def _response(state: PrinterState) -> PrinterStateResponse:
    return PrinterStateResponse(
        next_tag_number=state.next_tag_number,
        is_set=state.is_set,
        hint=state.hint,
        running_low=state.running_low,
        ceiling_warning=state.ceiling_warning,
        highest_asset_id=state.highest_asset_id,
        roll=state.roll,
    )


@router.get("/printer")
async def get_printer(token: Token, reader: Reader, ceiling: Ceiling) -> PrinterStateResponse:
    """The printer settings with the hint, running-low and ceiling state."""
    return _response(await read_state(reader, token, ceiling))


class NextTagNumberRequest(BaseModel):
    next_tag_number: int = Field(ge=1, le=TAG_NUMBER_MAX)
    confirm: bool = False
    """Confirms a backward move."""


@router.put("/printer/next-tag-number")
async def put_next_tag_number(
    request: NextTagNumberRequest, token: Token, reader: Reader, ceiling: Ceiling
) -> PrinterStateResponse:
    """Set the Next tag number.

    409 when a backward move reaches Homebox's highest tag-range asset ID, 428 when a
    backward move needs ``confirm``.
    """
    try:
        state = await set_next_tag_number(reader, token, ceiling, request.next_tag_number, confirm=request.confirm)
    except PrinterSettingsRefused as e:
        raise HTTPException(status_code=409, detail=str(e)) from e
    except ConfirmRequired as e:
        raise HTTPException(status_code=428, detail=str(e)) from e
    return _response(state)


@router.put("/printer/roll")
async def put_roll(roll: RollSettings, token: Token, reader: Reader, ceiling: Ceiling) -> PrinterStateResponse:
    """Replace the shared roll settings; 422 for a value outside its range.

    Every device's next print and Test print use them.
    """
    return _response(await set_roll(roll, reader, token, ceiling))


class ReserveRequest(BaseModel):
    count: int = Field(ge=1, le=MAX_RESERVE)


class ReserveResponse(BaseModel):
    numbers: list[int]
    """The reserved tag numbers, consecutive."""
    next_tag_number: int
    """The Next tag number after the reservation."""


@router.post("/printer/reserve")
async def post_reserve(request: ReserveRequest, token: Token, reader: Reader, ceiling: Ceiling) -> ReserveResponse:
    """Reserve ``count`` consecutive tag numbers for one print.

    409 while the Next tag number is unset or when a number would reach 999-000.
    """
    try:
        numbers = await reserve(reader, token, ceiling, request.count)
    except PrinterSettingsRefused as e:
        raise HTTPException(status_code=409, detail=str(e)) from e
    return ReserveResponse(numbers=numbers, next_tag_number=numbers[-1] + 1)
