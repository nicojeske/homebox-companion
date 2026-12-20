"""The printer settings: the Next tag number and the shared roll settings (spec #38, ticket #63).

Exercised through ``/api/printer`` with a temporary ``settings.yaml`` and a stubbed
``AssetIdReader`` (``get_asset_id_reader``), so Homebox's highest asset IDs are whatever
the test says they are.
"""

from __future__ import annotations

import asyncio
import json
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from homebox_companion import HomeboxConnectionError
from homebox_companion.core import persistent_settings
from server.services.asset_id_reader import HighestAssetIds

_ROLL_DEFAULTS = json.loads(
    (Path(__file__).resolve().parents[1] / "frontend/src/lib/printer/rollDefaults.json").read_text(encoding="utf-8")
)


@pytest.fixture
def settings_file(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Point settings.yaml at a fresh temporary directory (a first boot)."""
    path = tmp_path / "settings.yaml"
    monkeypatch.setattr(persistent_settings, "DATA_DIR", tmp_path)
    monkeypatch.setattr(persistent_settings, "SETTINGS_FILE", path)
    persistent_settings.clear_settings_cache()
    yield path
    persistent_settings.clear_settings_cache()


def _restart() -> None:
    """Forget everything held in memory, as a server restart would."""
    persistent_settings.clear_settings_cache()


def test_next_tag_number_is_unset_on_first_boot(settings_file: Path) -> None:
    assert persistent_settings.get_settings().printer.next_tag_number is None


def test_roll_settings_default_to_the_frontend_renderer_values(settings_file: Path) -> None:
    roll = persistent_settings.get_settings().printer.roll
    assert roll.model_dump() == {
        "x_offset": 58,
        "gap": 16,
        "row_height": 75,
        "density": 6,
        "speed": 1,
    }
    # The frontend renderer reads the same file, so the two cannot drift apart.
    assert roll.model_dump() == _ROLL_DEFAULTS


def test_printer_settings_persist_across_restarts(settings_file: Path) -> None:
    settings = persistent_settings.get_settings()
    settings.printer.next_tag_number = 1281
    persistent_settings.save_settings(settings)

    _restart()

    assert persistent_settings.get_settings().printer.next_tag_number == 1281
    assert "printer" in settings_file.read_text(encoding="utf-8")


# ---------------------------------------------------------------------------
# /api/printer
# ---------------------------------------------------------------------------


class _StubReader:
    """Stands in for AssetIdReader: answers ``highest`` with what the test sets."""

    def __init__(self, highest: int = 999_234, highest_tag_number: int = 0) -> None:
        self.highs = HighestAssetIds(highest=highest, highest_tag_number=highest_tag_number)
        self.fail = False
        self.calls = 0

    async def highest(self, token: str) -> HighestAssetIds:
        self.calls += 1
        await asyncio.sleep(0)  # yield, as a real Homebox round trip would
        if self.fail:
            raise HomeboxConnectionError("Homebox is down")
        return self.highs


@pytest.fixture
def reader() -> _StubReader:
    return _StubReader()


@pytest.fixture
def api(settings_file: Path, reader: _StubReader) -> TestClient:
    from server.api import printer as printer_module
    from server.dependencies import get_asset_id_reader, get_token
    from server.services.printer_settings import CeilingCheck, get_ceiling_check

    ceiling = CeilingCheck()
    app = FastAPI()
    app.include_router(printer_module.router)
    app.dependency_overrides[get_token] = lambda: "fake-token"
    app.dependency_overrides[get_asset_id_reader] = lambda: reader
    app.dependency_overrides[get_ceiling_check] = lambda: ceiling
    return TestClient(app)


def _set_stored(next_tag_number: int | None) -> None:
    settings = persistent_settings.get_settings()
    settings.printer.next_tag_number = next_tag_number
    persistent_settings.save_settings(settings)


def test_state_on_first_boot(api: TestClient, reader: _StubReader) -> None:
    reader.highs = HighestAssetIds(highest=999_234, highest_tag_number=1280)

    body = api.get("/printer").json()

    assert body == {
        "next_tag_number": None,
        "is_set": False,
        "hint": 1281,
        "running_low": False,
        "ceiling_warning": False,
        "highest_asset_id": 999_234,
        "roll": _ROLL_DEFAULTS,
    }


def test_hint_starts_at_one_when_homebox_holds_no_tag_number(api: TestClient, reader: _StubReader) -> None:
    reader.highs = HighestAssetIds(highest=999_234, highest_tag_number=0)
    assert api.get("/printer").json()["hint"] == 1


def test_ceiling_warning_when_homebox_highest_is_below_999_000(api: TestClient, reader: _StubReader) -> None:
    reader.highs = HighestAssetIds(highest=1500, highest_tag_number=1500)

    body = api.get("/printer").json()

    assert body["ceiling_warning"] is True
    assert body["highest_asset_id"] == 1500


def test_ceiling_check_is_kept_from_the_first_read_after_start(api: TestClient, reader: _StubReader) -> None:
    reader.highs = HighestAssetIds(highest=1500, highest_tag_number=1500)
    api.get("/printer")

    reader.highs = HighestAssetIds(highest=999_234, highest_tag_number=1500)

    assert api.get("/printer").json()["ceiling_warning"] is True


def test_a_failed_read_leaves_the_ceiling_unchecked_until_the_next_read(api: TestClient, reader: _StubReader) -> None:
    reader.fail = True
    body = api.get("/printer").json()
    assert body["hint"] is None
    assert body["ceiling_warning"] is False
    assert body["highest_asset_id"] is None

    reader.fail = False
    reader.highs = HighestAssetIds(highest=1500, highest_tag_number=1500)

    assert api.get("/printer").json()["ceiling_warning"] is True


@pytest.mark.parametrize(
    ("next_tag_number", "running_low"),
    [(None, False), (1281, False), (989_000, False), (989_001, True), (998_999, True)],
)
def test_running_low_once_fewer_than_10000_tag_numbers_remain(
    api: TestClient, next_tag_number: int | None, running_low: bool
) -> None:
    _set_stored(next_tag_number)

    body = api.get("/printer").json()

    assert body["next_tag_number"] == next_tag_number
    assert body["is_set"] is (next_tag_number is not None)
    assert body["running_low"] is running_low
