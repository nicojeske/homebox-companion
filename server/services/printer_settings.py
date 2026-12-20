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
