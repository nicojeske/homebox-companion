"""The Next tag number and the shared roll settings (spec #38, ticket #63).

The Next tag number lives in ``settings.yaml`` (``printer`` section) and is the single
source of tag numbers for every print on every device:

- **Reading** returns it with derived state: whether it is set, a prefill hint
  (Homebox's highest tag-range asset ID + 1), whether fewer than 10,000 tag numbers
  remain, and the ceiling warning (ADR 0002).
- **Setting** it forward is always allowed. Moving it backward is refused at or below
  Homebox's highest tag-range asset ID and otherwise needs an explicit confirm.
- **Reserving** n numbers is atomic: one lock around read, bump, write. It first bumps
  the Next tag number past Homebox's highest tag-range asset ID if it is behind, and
  refuses when the number is unset or a reserved number would reach 999-000. Numbers
  count as used once reserved; one that never gets stuck on anything is a harmless gap.

**The ceiling check** (ADR 0002) needs a user token to read Homebox, and there is none
at server start. So the "startup" check runs on the first read of the printer state
after the server starts and its answer is kept for the life of the process
(``CeilingCheck``). A failed read leaves it unchecked, and the next read tries again.
"""

from __future__ import annotations

import threading
from dataclasses import dataclass
from typing import TYPE_CHECKING

from loguru import logger

from homebox_companion import HomeboxAuthError
from homebox_companion.core.exceptions import HomeboxCompanionError
from homebox_companion.core.persistent_settings import RollSettings, get_settings, save_settings
from server.services.asset_ids import AUTOMATIC_ZONE_START, TAG_NUMBER_MAX, format_asset_id

if TYPE_CHECKING:
    from server.services.asset_id_reader import AssetIdReader, HighestAssetIds

RUNNING_LOW_BELOW = 10_000
"""Warn once fewer than this many tag numbers remain (Next tag number above 989-000)."""

MAX_RESERVE = 100
"""Most numbers one reservation takes: a Print tags batch of 50 rows of two."""

NOT_SET_MESSAGE = "Set the Next tag number in Settings → Printer"


class PrinterSettingsRefused(Exception):
    """A change to the Next tag number, or a reservation, that is not allowed."""


class ConfirmRequired(Exception):
    """Moving the Next tag number backward: allowed, but only with an explicit confirm."""


@dataclass(frozen=True)
class PrinterState:
    """The printer settings with what is derived from them."""

    next_tag_number: int | None
    hint: int | None
    """Homebox's highest tag-range asset ID + 1; ``None`` when Homebox could not be read."""
    ceiling_warning: bool
    """Homebox's highest asset ID was below 999-000 at the check (ADR 0002)."""
    highest_asset_id: int | None
    """Homebox's highest asset ID at the check; ``None`` while unchecked."""
    roll: RollSettings

    @property
    def is_set(self) -> bool:
        return self.next_tag_number is not None

    @property
    def running_low(self) -> bool:
        return self.next_tag_number is not None and AUTOMATIC_ZONE_START - self.next_tag_number < RUNNING_LOW_BELOW


class CeilingCheck:
    """The startup ceiling check: Homebox's highest asset ID, kept from the first read.

    Usage:
        ceiling.record(highs.highest)   # only the first call sticks
        ceiling.highest                 # None until recorded
    """

    def __init__(self) -> None:
        self.highest: int | None = None

    def record(self, highest: int) -> None:
        if self.highest is None:
            self.highest = highest
            if highest < AUTOMATIC_ZONE_START:
                logger.warning(
                    f"Homebox's highest asset ID is {format_asset_id(highest)}, below 999-000: "
                    "automatic asset IDs can land on tag numbers (ADR 0002)"
                )

    @property
    def warning(self) -> bool:
        return self.highest is not None and self.highest < AUTOMATIC_ZONE_START


_ceiling_check = CeilingCheck()


def get_ceiling_check() -> CeilingCheck:
    """The process-wide ceiling check. Can be overridden in tests via app.dependency_overrides."""
    return _ceiling_check


# One lock around every read-bump-write of the Next tag number. Nothing awaits inside it,
# so it also holds against requests served from the thread pool.
_next_tag_number_lock = threading.Lock()


async def _read_highest(reader: AssetIdReader, token: str, ceiling: CeilingCheck) -> HighestAssetIds:
    highs = await reader.highest(token)
    ceiling.record(highs.highest)
    return highs


async def read_state(reader: AssetIdReader, token: str, ceiling: CeilingCheck) -> PrinterState:
    """The printer settings with the hint, running-low and ceiling state.

    Homebox being unreachable does not fail the read: the hint is then ``None``.
    """
    hint: int | None = None
    try:
        highs = await _read_highest(reader, token, ceiling)
        hint = highs.highest_tag_number + 1
    except HomeboxAuthError:
        raise
    except HomeboxCompanionError as e:
        logger.warning(f"Could not read Homebox's highest asset IDs for the printer settings: {e}")
    return _state(hint, ceiling)


def _state(hint: int | None, ceiling: CeilingCheck) -> PrinterState:
    printer = get_settings().printer
    return PrinterState(
        next_tag_number=printer.next_tag_number,
        hint=hint,
        ceiling_warning=ceiling.warning,
        highest_asset_id=ceiling.highest,
        roll=printer.roll,
    )


async def set_next_tag_number(
    reader: AssetIdReader, token: str, ceiling: CeilingCheck, value: int, *, confirm: bool = False
) -> PrinterState:
    """Set the Next tag number (a tag number, 1 to 998,999).

    Raises:
        PrinterSettingsRefused: a backward move to or below Homebox's highest tag-range asset ID.
        ConfirmRequired: any other backward move without ``confirm``.
    """
    if not 1 <= value <= TAG_NUMBER_MAX:
        raise ValueError(f"The Next tag number must be a tag number, 000-001 to {format_asset_id(TAG_NUMBER_MAX)}")

    highs = await _read_highest(reader, token, ceiling)
    with _next_tag_number_lock:
        settings = get_settings()
        current = settings.printer.next_tag_number
        if current is not None and value < current:
            if value <= highs.highest_tag_number:
                raise PrinterSettingsRefused(
                    f"Homebox already holds tag number {format_asset_id(highs.highest_tag_number)}: "
                    f"the Next tag number can't go back to {format_asset_id(value)}"
                )
            if not confirm:
                raise ConfirmRequired("Numbers you skip back over may already be printed")
        settings.printer.next_tag_number = value
        save_settings(settings)

    logger.info(f"Next tag number set to {format_asset_id(value)} (was {_formatted(current)})")
    return _state(highs.highest_tag_number + 1, ceiling)


async def set_roll(roll: RollSettings, reader: AssetIdReader, token: str, ceiling: CeilingCheck) -> PrinterState:
    """Replace the shared roll settings (already range-checked by ``RollSettings``).

    The next print on every device uses them.
    """
    with _next_tag_number_lock:
        settings = get_settings()
        settings.printer.roll = roll
        save_settings(settings)
    logger.info(f"Roll settings set to {roll.model_dump()}")
    return await read_state(reader, token, ceiling)


def _formatted(number: int | None) -> str:
    return format_asset_id(number) if number is not None else "unset"


async def reserve(reader: AssetIdReader, token: str, ceiling: CeilingCheck, count: int) -> list[int]:
    """Reserve ``count`` consecutive tag numbers and move the Next tag number past them.

    Bumps the Next tag number past Homebox's highest tag-range asset ID first if it is
    behind. The reserved numbers count as used from here on.

    Raises:
        PrinterSettingsRefused: the Next tag number is unset, or a reserved number would
            reach 999-000.
    """
    if not 1 <= count <= MAX_RESERVE:
        raise ValueError(f"Reserve 1 to {MAX_RESERVE} tag numbers at a time")

    if get_settings().printer.next_tag_number is None:
        raise PrinterSettingsRefused(NOT_SET_MESSAGE)
    highs = await _read_highest(reader, token, ceiling)

    with _next_tag_number_lock:
        settings = get_settings()
        current = settings.printer.next_tag_number
        if current is None:
            raise PrinterSettingsRefused(NOT_SET_MESSAGE)
        first = max(current, highs.highest_tag_number + 1)
        after = first + count
        if after - 1 >= AUTOMATIC_ZONE_START:
            raise PrinterSettingsRefused(
                f"Only {max(AUTOMATIC_ZONE_START - first, 0)} tag numbers are left before 999-000, "
                f"{count} were asked for: 999-000 and up are automatic asset IDs"
            )
        settings.printer.next_tag_number = after
        save_settings(settings)

    if first != current:
        logger.info(
            f"Next tag number {format_asset_id(current)} was behind Homebox's highest tag number "
            f"{format_asset_id(highs.highest_tag_number)}: moved past it"
        )
    logger.info(f"Reserved tag numbers {format_asset_id(first)} to {format_asset_id(after - 1)}")
    return list(range(first, after))
