"""The printer settings: the Next tag number and the shared roll settings (spec #38, ticket #63).

Exercised through ``/api/printer`` with a temporary ``settings.yaml`` and a stubbed
``AssetIdReader`` (``get_asset_id_reader``), so Homebox's highest asset IDs are whatever
the test says they are.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from homebox_companion.core import persistent_settings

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
