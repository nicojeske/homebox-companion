"""Printer settings: the Next tag number, reserving tag numbers, the roll settings.

See ``server/services/printer_settings.py`` for the rules.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from homebox_companion.core.persistent_settings import RollSettings
from server.services.asset_id_reader import AssetIdReader
from server.services.printer_settings import CeilingCheck, PrinterState, get_ceiling_check, read_state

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
