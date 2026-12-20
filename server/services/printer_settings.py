"""The Next tag number and the shared roll settings (spec #38).

The Next tag number lives in ``settings.yaml`` (``printer`` section) and is the single
source of tag numbers for every print on every device:

- **Reading** returns it with derived state: whether it is set, a prefill hint
  (Homebox's highest tag-range asset ID + 1), where the next reservation starts,
  whether fewer than 10,000 tag numbers remain, and the ceiling warning (ADR 0002).
- **Setting** it forward is allowed. A first set or a backward move is refused at or
  below Homebox's highest tag-range asset ID; any other backward move needs an
  explicit confirm.
- **Reserving** n numbers is atomic: one lock around read, bump, write. It first bumps
  the Next tag number past Homebox's highest tag-range asset ID if it is behind, and
  refuses when the number is unset or a reserved number would reach 999-000. Numbers
  count as used once reserved; one that never gets stuck on anything is a harmless gap.

**The ceiling check** (ADR 0002): every read of the printer state reads Homebox's
highest asset IDs afresh, so the ceiling warning and the hint always come from the same
read. At server start the check runs once when the server has a Homebox credential of
its own (``HBC_HOMEBOX_API_KEY``); without one it first runs on the first printer read.
Its last answer (``CeilingCheck``) stands in while Homebox cannot be read.
"""

from __future__ import annotations

import threading
from typing import TYPE_CHECKING

from loguru import logger
from pydantic import BaseModel, computed_field

from homebox_companion import HomeboxAuthError
from homebox_companion.core.exceptions import HomeboxCompanionError
from homebox_companion.core.persistent_settings import RollSettings, get_settings, save_settings
from server.services.asset_ids import AUTOMATIC_ZONE_START, TAG_NUMBER_MAX, format_asset_id

if TYPE_CHECKING:
    from server.services.asset_id_reader import AssetIdReader, HighestAssetIds

RUNNING_LOW_BELOW = 10_000
"""Warn once fewer than this many tag numbers remain (the next print starts above 989-000)."""

MAX_RESERVE = 100
"""Most numbers one reservation takes: a Print tags batch of 50 rows of two."""

NOT_SET_MESSAGE = "Set the Next tag number in Settings → Printer"
"""Also the frontend's wording (``frontend/src/lib/utils/sharedMessages.json``)."""


class PrinterSettingsRefused(Exception):
    """A change to the Next tag number, or a reservation, that is not allowed."""


class ConfirmRequired(Exception):
    """Moving the Next tag number backward: allowed, but only with an explicit confirm."""


class PrinterState(BaseModel):
    """The printer settings with what is derived from them; ``/api/printer`` returns it."""

    next_tag_number: int | None
    hint: int | None
    """Homebox's highest tag-range asset ID + 1; ``None`` when Homebox could not be read."""
    ceiling_warning: bool
    """Homebox's highest asset ID is below 999-000 (ADR 0002)."""
    highest_asset_id: int | None
    """Homebox's highest asset ID; ``None`` while it was never read."""
    roll: RollSettings

    @computed_field
    @property
    def is_set(self) -> bool:
        return self.next_tag_number is not None

    @computed_field
    @property
    def running_low(self) -> bool:
        """Fewer than 10,000 tag numbers remain from where the next print starts."""
        return self.reserve_from is not None and AUTOMATIC_ZONE_START - self.reserve_from < RUNNING_LOW_BELOW

    @computed_field
    @property
    def reserve_from(self) -> int | None:
        """The first number the next reservation takes: past Homebox's highest tag number if behind."""
        if self.next_tag_number is None:
            return None
        return max(self.next_tag_number, self.hint or 0)


class CeilingCheck:
    """The ceiling check's last answer: Homebox's highest asset ID.

    Usage:
        ceiling.record(highs.highest)   # every read; warns in the log when below 999-000
        ceiling.highest                 # None until the first read
    """

    def __init__(self) -> None:
        self.highest: int | None = None

    def record(self, highest: int) -> None:
        was_warning = self.warning
        self.highest = highest
        if self.warning and not was_warning:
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


async def check_ceiling_at_startup(reader: AssetIdReader, api_key: str | None, ceiling: CeilingCheck) -> None:
    """Run the ceiling check at server start, when the server has a Homebox credential of its own.

    Without one (users log in) there is nothing to read Homebox with yet: the check then
    first runs on the first printer read. A failed read is logged, never fatal.
    """
    if not api_key:
        return
    try:
        ceiling.record((await reader.highest(api_key)).highest)
    except Exception as e:  # noqa: BLE001 - startup goes on without the check
        logger.warning(f"Could not check Homebox's asset ID ceiling at startup: {e}")


# One lock around every read-modify-write of the printer settings (the Next tag number and
# the roll). Nothing awaits inside it, so it also holds against requests served from the
# thread pool.
_printer_settings_lock = threading.Lock()


def _formatted(number: int | None) -> str:
    return format_asset_id(number) if number is not None else "unset"


def _numbers_left(left: int) -> str:
    """How many tag numbers are left before 999-000, in words: "Only 1 tag number is left …"."""
    if left <= 0:
        return "No tag numbers are left before 999-000"
    return f"Only {left:,} tag number{' is' if left == 1 else 's are'} left before 999-000"


class PrinterSettingsService:
    """The printer settings, read and changed as one request's user (it reads Homebox).

    Usage (FastAPI dependency ``get_printer_settings``):
        state = await service.state()
        numbers = await service.reserve(2)
    """

    def __init__(self, reader: AssetIdReader, token: str, ceiling: CeilingCheck) -> None:
        self._reader = reader
        self._token = token
        self._ceiling = ceiling

    async def _read_highest(self) -> HighestAssetIds:
        highs = await self._reader.highest(self._token)
        self._ceiling.record(highs.highest)
        return highs

    def _state(self, highs: HighestAssetIds | None) -> PrinterState:
        printer = get_settings().printer
        highest = highs.highest if highs else self._ceiling.highest
        return PrinterState(
            next_tag_number=printer.next_tag_number,
            hint=highs.highest_tag_number + 1 if highs else None,
            ceiling_warning=highest is not None and highest < AUTOMATIC_ZONE_START,
            highest_asset_id=highest,
            roll=printer.roll,
        )

    async def state(self) -> PrinterState:
        """The printer settings with the hint, running-low and ceiling state.

        Homebox being unreachable does not fail the read: the hint is then ``None`` and
        the ceiling state is the last one read.
        """
        highs: HighestAssetIds | None = None
        try:
            highs = await self._read_highest()
        except HomeboxAuthError:
            raise
        except HomeboxCompanionError as e:
            logger.warning(f"Could not read Homebox's highest asset IDs for the printer settings: {e}")
        return self._state(highs)

    async def set_next_tag_number(self, value: int, *, confirm: bool = False) -> PrinterState:
        """Set the Next tag number (a tag number, 1 to 998,999).

        Raises:
            PrinterSettingsRefused: a first set or a backward move to or below Homebox's
                highest tag-range asset ID.
            ConfirmRequired: any other backward move without ``confirm``.
        """
        if not 1 <= value <= TAG_NUMBER_MAX:
            raise ValueError(f"The Next tag number must be a tag number, 000-001 to {format_asset_id(TAG_NUMBER_MAX)}")

        highs = await self._read_highest()
        with _printer_settings_lock:
            settings = get_settings()
            current = settings.printer.next_tag_number
            if (current is None or value < current) and value <= highs.highest_tag_number:
                raise PrinterSettingsRefused(
                    f"Homebox already holds tag number {format_asset_id(highs.highest_tag_number)}: "
                    f"the Next tag number can't be {format_asset_id(value)}"
                )
            if current is not None and value < current and not confirm:
                raise ConfirmRequired("Numbers you skip back over may already be printed")
            settings.printer.next_tag_number = value
            save_settings(settings)

        logger.info(f"Next tag number set to {format_asset_id(value)} (was {_formatted(current)})")
        return self._state(highs)

    async def set_roll(self, roll: RollSettings) -> PrinterState:
        """Replace the shared roll settings (already range-checked by ``RollSettings``).

        The next print on every device uses them.
        """
        with _printer_settings_lock:
            settings = get_settings()
            settings.printer.roll = roll
            save_settings(settings)
        logger.info(f"Roll settings set to {roll.model_dump()}")
        return await self.state()

    async def reserve(self, count: int) -> tuple[list[int], PrinterState]:
        """Reserve ``count`` consecutive tag numbers and move the Next tag number past them.

        Bumps the Next tag number past Homebox's highest tag-range asset ID first if it is
        behind. The reserved numbers count as used from here on. Returns them with the
        printer state after the reservation.

        Raises:
            PrinterSettingsRefused: the Next tag number is unset, or a reserved number would
                reach 999-000.
        """
        if not 1 <= count <= MAX_RESERVE:
            raise ValueError(f"Reserve 1 to {MAX_RESERVE} tag numbers at a time")

        if get_settings().printer.next_tag_number is None:
            raise PrinterSettingsRefused(NOT_SET_MESSAGE)
        highs = await self._read_highest()

        with _printer_settings_lock:
            settings = get_settings()
            current = settings.printer.next_tag_number
            if current is None:
                raise PrinterSettingsRefused(NOT_SET_MESSAGE)
            first = max(current, highs.highest_tag_number + 1)
            after = first + count
            if after - 1 >= AUTOMATIC_ZONE_START:
                raise PrinterSettingsRefused(
                    f"{_numbers_left(AUTOMATIC_ZONE_START - first)}, this print needs {count}: "
                    "999-000 and up are automatic asset IDs"
                )
            settings.printer.next_tag_number = after
            save_settings(settings)

        if first != current:
            logger.info(
                f"Next tag number {format_asset_id(current)} was behind Homebox's highest tag number "
                f"{format_asset_id(highs.highest_tag_number)}: moved past it"
            )
        logger.info(f"Reserved tag numbers {format_asset_id(first)} to {format_asset_id(after - 1)}")
        return list(range(first, after)), self._state(highs)
