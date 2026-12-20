"""The printer settings: the Next tag number and the shared roll settings (spec #38, ticket #63).

Exercised through ``/api/printer`` with a temporary ``settings.yaml`` and a stubbed
``AssetIdReader`` (``get_asset_id_reader``), so Homebox's highest asset IDs are whatever
the test says they are.
"""

from __future__ import annotations

import asyncio
import json
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from homebox_companion import HomeboxConnectionError
from homebox_companion.core import persistent_settings
from server.services.asset_id_reader import HighestAssetIds

_FRONTEND = Path(__file__).resolve().parents[1] / "frontend/src/lib"
_ROLL_SPEC = json.loads((_FRONTEND / "printer/rollSettings.json").read_text(encoding="utf-8"))
_ROLL_DEFAULTS = {key: spec["default"] for key, spec in _ROLL_SPEC.items()}
_SHARED_MESSAGES = json.loads((_FRONTEND / "utils/sharedMessages.json").read_text(encoding="utf-8"))


@pytest.fixture
def settings_file(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[Path]:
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


def test_roll_ranges_are_the_frontend_form_ranges() -> None:
    """The frontend's roll form checks the same ranges (``rollSettings.json``)."""
    from annotated_types import Ge, Le

    for key, field in persistent_settings.RollSettings.model_fields.items():
        bounds = {type(m): m for m in field.metadata}
        assert (bounds[Ge].ge, bounds[Le].le) == (_ROLL_SPEC[key]["min"], _ROLL_SPEC[key]["max"]), key
    assert set(persistent_settings.RollSettings.model_fields) == set(_ROLL_SPEC)


def test_refusals_the_frontend_shows_before_asking_use_the_server_wording() -> None:
    from server.services.asset_id_refusal import ZONE_MESSAGE
    from server.services.printer_settings import NOT_SET_MESSAGE

    assert _SHARED_MESSAGES == {"automaticZone": ZONE_MESSAGE, "nextTagNumberNotSet": NOT_SET_MESSAGE}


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
        "reserve_from": None,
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


def test_the_ceiling_warning_follows_each_read_and_agrees_with_the_hint(api: TestClient, reader: _StubReader) -> None:
    reader.highs = HighestAssetIds(highest=1500, highest_tag_number=1500)
    assert api.get("/printer").json()["ceiling_warning"] is True

    reader.highs = HighestAssetIds(highest=2024, highest_tag_number=2024)
    body = api.get("/printer").json()
    assert body["highest_asset_id"] == 2024
    assert body["hint"] == 2025

    reader.highs = HighestAssetIds(highest=999_234, highest_tag_number=2024)
    assert api.get("/printer").json()["ceiling_warning"] is False


def test_a_failed_read_keeps_the_last_ceiling_answer(api: TestClient, reader: _StubReader) -> None:
    reader.highs = HighestAssetIds(highest=1500, highest_tag_number=1500)
    api.get("/printer")

    reader.fail = True
    body = api.get("/printer").json()

    assert body["hint"] is None
    assert body["ceiling_warning"] is True
    assert body["highest_asset_id"] == 1500


def test_the_ceiling_is_checked_at_startup_with_a_server_credential(reader: _StubReader) -> None:
    from server.services.printer_settings import CeilingCheck, check_ceiling_at_startup

    reader.highs = HighestAssetIds(highest=1500, highest_tag_number=1500)
    ceiling = CeilingCheck()

    asyncio.run(check_ceiling_at_startup(reader, "api-key", ceiling))  # ty: ignore[invalid-argument-type]

    assert ceiling.warning is True
    assert ceiling.highest == 1500


def test_without_a_server_credential_the_startup_check_waits_for_a_user(reader: _StubReader) -> None:
    from server.services.printer_settings import CeilingCheck, check_ceiling_at_startup

    ceiling = CeilingCheck()

    asyncio.run(check_ceiling_at_startup(reader, None, ceiling))  # ty: ignore[invalid-argument-type]

    assert reader.calls == 0
    assert ceiling.highest is None


def test_a_failed_startup_check_does_not_stop_the_server(reader: _StubReader) -> None:
    from server.services.printer_settings import CeilingCheck, check_ceiling_at_startup

    reader.fail = True
    ceiling = CeilingCheck()

    asyncio.run(check_ceiling_at_startup(reader, "api-key", ceiling))  # ty: ignore[invalid-argument-type]

    assert ceiling.highest is None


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


def test_running_low_counts_from_where_the_next_print_starts(api: TestClient, reader: _StubReader) -> None:
    _set_stored(1600)
    reader.highs = HighestAssetIds(highest=999_234, highest_tag_number=995_000)

    body = api.get("/printer").json()

    assert body["reserve_from"] == 995_001
    assert body["running_low"] is True


# ---------------------------------------------------------------------------
# Setting the Next tag number
# ---------------------------------------------------------------------------


def _put(api: TestClient, value: int, *, confirm: bool = False):
    return api.put("/printer/next-tag-number", json={"next_tag_number": value, "confirm": confirm})


def test_first_set_stores_the_number(api: TestClient) -> None:
    response = _put(api, 1281)

    assert response.status_code == 200
    assert response.json()["next_tag_number"] == 1281
    assert response.json()["is_set"] is True
    _restart()
    assert persistent_settings.get_settings().printer.next_tag_number == 1281


def test_a_first_set_at_or_below_homebox_highest_tag_number_is_refused(api: TestClient, reader: _StubReader) -> None:
    reader.highs = HighestAssetIds(highest=999_234, highest_tag_number=23)

    for value in (10, 23):
        response = _put(api, value)
        assert response.status_code == 409
        assert response.json()[
            "detail"
        ] == "Homebox already holds tag number 000-023: the Next tag number can't be " + (
            "000-010" if value == 10 else "000-023"
        )

    assert persistent_settings.get_settings().printer.next_tag_number is None
    assert _put(api, 24).status_code == 200


def test_a_failed_write_leaves_the_next_tag_number_as_it_was(api: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    from server.services import printer_settings

    _set_stored(1281)

    def broken_save(settings: object) -> None:
        raise OSError("disk full")

    monkeypatch.setattr(printer_settings, "save_settings", broken_save)
    with pytest.raises(OSError):
        _put(api, 1300)
    with pytest.raises(OSError):
        _reserve(api, 2)

    assert persistent_settings.get_settings().printer.next_tag_number == 1281


def test_moving_forward_is_always_allowed(api: TestClient, reader: _StubReader) -> None:
    reader.highs = HighestAssetIds(highest=999_234, highest_tag_number=5000)
    _set_stored(1281)

    response = _put(api, 1300)

    assert response.status_code == 200
    assert response.json()["next_tag_number"] == 1300


def test_moving_backward_at_or_below_homebox_highest_tag_number_is_refused(
    api: TestClient, reader: _StubReader
) -> None:
    reader.highs = HighestAssetIds(highest=999_234, highest_tag_number=1250)
    _set_stored(1281)

    for value in (1250, 1200):
        response = _put(api, value, confirm=True)
        assert response.status_code == 409
        assert "001-250" in response.json()["detail"]

    assert persistent_settings.get_settings().printer.next_tag_number == 1281


def test_moving_backward_above_homebox_highest_needs_a_confirm(api: TestClient, reader: _StubReader) -> None:
    reader.highs = HighestAssetIds(highest=999_234, highest_tag_number=1250)
    _set_stored(1281)

    unconfirmed = _put(api, 1251)
    assert unconfirmed.status_code == 428
    assert unconfirmed.json()["detail"] == "Numbers you skip back over may already be printed"
    assert persistent_settings.get_settings().printer.next_tag_number == 1281

    confirmed = _put(api, 1251, confirm=True)
    assert confirmed.status_code == 200
    assert confirmed.json()["next_tag_number"] == 1251


@pytest.mark.parametrize("value", [0, -1, 999_000, 999_001])
def test_only_tag_numbers_can_be_set(api: TestClient, value: int) -> None:
    assert _put(api, value).status_code == 422
    assert persistent_settings.get_settings().printer.next_tag_number is None


# ---------------------------------------------------------------------------
# Roll settings
# ---------------------------------------------------------------------------


def test_roll_settings_are_saved_and_read_back_by_any_device(api: TestClient) -> None:
    roll = {"x_offset": 40, "gap": 20, "row_height": 80, "density": 9, "speed": 3}

    response = api.put("/printer/roll", json=roll)

    assert response.status_code == 200
    assert response.json()["roll"] == roll
    assert api.get("/printer").json()["roll"] == roll
    _restart()
    assert persistent_settings.get_settings().printer.roll.model_dump() == roll


def test_saving_the_defaults_resets_the_roll_settings(api: TestClient) -> None:
    api.put("/printer/roll", json={"x_offset": 40, "gap": 20, "row_height": 80, "density": 9, "speed": 3})

    assert api.put("/printer/roll", json=_ROLL_DEFAULTS).json()["roll"] == _ROLL_DEFAULTS


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("x_offset", -1),
        ("x_offset", 384),
        ("gap", -1),
        ("row_height", 29),
        ("row_height", 301),
        ("density", 0),
        ("density", 16),
        ("speed", 0),
        ("speed", 6),
    ],
)
def test_a_roll_setting_out_of_range_is_refused_and_nothing_changes(api: TestClient, field: str, value: int) -> None:
    response = api.put("/printer/roll", json={**_ROLL_DEFAULTS, field: value})

    assert response.status_code == 422
    assert api.get("/printer").json()["roll"] == _ROLL_DEFAULTS


def test_saving_the_roll_keeps_the_next_tag_number(api: TestClient) -> None:
    _set_stored(1281)

    api.put("/printer/roll", json=_ROLL_DEFAULTS)

    assert api.get("/printer").json()["next_tag_number"] == 1281


# ---------------------------------------------------------------------------
# Reserving tag numbers
# ---------------------------------------------------------------------------


def _reserve(api: TestClient, count: int):
    return api.post("/printer/reserve", json={"count": count})


def test_reserve_returns_consecutive_numbers_and_moves_on_by_exactly_n(api: TestClient) -> None:
    _set_stored(1281)

    first = _reserve(api, 2)
    second = _reserve(api, 3)

    assert first.status_code == 200
    assert first.json()["numbers"] == [1281, 1282]
    assert first.json()["state"]["next_tag_number"] == 1283
    assert second.json()["numbers"] == [1283, 1284, 1285]
    assert second.json()["state"]["next_tag_number"] == 1286
    _restart()
    assert persistent_settings.get_settings().printer.next_tag_number == 1286


def test_reserve_bumps_past_homebox_highest_tag_number_when_behind(api: TestClient, reader: _StubReader) -> None:
    reader.highs = HighestAssetIds(highest=999_234, highest_tag_number=1300)
    _set_stored(1281)

    response = _reserve(api, 2)

    assert response.json()["numbers"] == [1301, 1302]
    assert response.json()["state"]["next_tag_number"] == 1303


def test_the_state_says_where_the_next_reservation_starts(api: TestClient, reader: _StubReader) -> None:
    reader.highs = HighestAssetIds(highest=999_234, highest_tag_number=1300)
    _set_stored(1281)

    assert api.get("/printer").json()["reserve_from"] == 1301
    _set_stored(1400)
    assert api.get("/printer").json()["reserve_from"] == 1400


def test_reserve_does_not_bump_when_ahead(api: TestClient, reader: _StubReader) -> None:
    reader.highs = HighestAssetIds(highest=999_234, highest_tag_number=1200)
    _set_stored(1281)

    assert _reserve(api, 1).json()["numbers"] == [1281]


def test_reserve_refuses_while_the_next_tag_number_is_unset(api: TestClient) -> None:
    response = _reserve(api, 2)

    assert response.status_code == 409
    assert response.json()["detail"] == "Set the Next tag number in Settings → Printer"
    assert persistent_settings.get_settings().printer.next_tag_number is None


def test_reserve_refuses_when_a_number_would_reach_999_000(api: TestClient) -> None:
    _set_stored(998_998)

    refused = _reserve(api, 3)  # 998-998, 998-999, 999-000
    assert refused.status_code == 409
    assert refused.json()["detail"] == (
        "Only 2 tag numbers are left before 999-000, this print needs 3: 999-000 and up are automatic asset IDs"
    )
    assert persistent_settings.get_settings().printer.next_tag_number == 998_998

    assert _reserve(api, 2).json()["numbers"] == [998_998, 998_999]
    exhausted = _reserve(api, 1)
    assert exhausted.status_code == 409
    assert exhausted.json()["detail"].startswith("No tag numbers are left before 999-000")


def test_reserve_refuses_when_the_bump_would_reach_999_000(api: TestClient, reader: _StubReader) -> None:
    reader.highs = HighestAssetIds(highest=999_234, highest_tag_number=998_999)
    _set_stored(1281)

    assert _reserve(api, 1).status_code == 409


@pytest.mark.parametrize("count", [0, -1, 101])
def test_reserve_takes_1_to_100_numbers(api: TestClient, count: int) -> None:
    _set_stored(1281)
    assert _reserve(api, count).status_code == 422


def test_concurrent_reservations_never_overlap(settings_file: Path, reader: _StubReader) -> None:
    from server.services.printer_settings import CeilingCheck, PrinterSettingsService

    _set_stored(1281)
    service = PrinterSettingsService(reader, "token", CeilingCheck())  # ty: ignore[invalid-argument-type]

    async def run() -> list[list[int]]:
        reservations = await asyncio.gather(*(service.reserve(2) for _ in range(20)))
        return [numbers for numbers, _ in reservations]

    batches = asyncio.run(run())

    numbers = [n for batch in batches for n in batch]
    assert sorted(numbers) == list(range(1281, 1281 + 40))
    for batch in batches:
        assert batch == [batch[0], batch[0] + 1]
    assert persistent_settings.get_settings().printer.next_tag_number == 1281 + 40


def test_concurrent_reservations_from_threads_never_overlap(api: TestClient) -> None:
    from concurrent.futures import ThreadPoolExecutor

    _set_stored(1281)

    with ThreadPoolExecutor(max_workers=8) as pool:
        responses = list(pool.map(lambda _: _reserve(api, 2), range(16)))

    numbers = [n for r in responses for n in r.json()["numbers"]]
    assert sorted(numbers) == list(range(1281, 1281 + 32))
    assert persistent_settings.get_settings().printer.next_tag_number == 1281 + 32
