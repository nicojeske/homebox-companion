"""The Catch-all location flag store (spec #43, ticket #131): ids per Homebox group in the data directory."""

from __future__ import annotations

import asyncio
from pathlib import Path

from server.services.catch_all import CatchAllLocations


def test_a_flag_is_per_group_and_survives_a_restart(tmp_path: Path) -> None:
    file = tmp_path / "catch-all.json"
    store = CatchAllLocations(file)
    asyncio.run(store.set_flag("g1", "garage", True))
    asyncio.run(store.set_flag("g2", "attic", True))

    again = CatchAllLocations(file)  # a new process reads the same file
    assert asyncio.run(again.flagged("g1")) == {"garage"}
    assert asyncio.run(again.flagged("g2")) == {"attic"}
    assert asyncio.run(again.flagged("g3")) == set()


def test_unflagging_removes_it(tmp_path: Path) -> None:
    store = CatchAllLocations(tmp_path / "c.json")
    asyncio.run(store.set_flag("g", "garage", True))
    asyncio.run(store.set_flag("g", "garage", False))
    assert asyncio.run(CatchAllLocations(tmp_path / "c.json").flagged("g")) == set()


def test_an_id_whose_location_is_gone_is_dropped_on_the_next_read(tmp_path: Path) -> None:
    file = tmp_path / "catch-all.json"
    store = CatchAllLocations(file)
    asyncio.run(store.set_flag("g", "garage", True))
    asyncio.run(store.set_flag("g", "shed", True))

    assert asyncio.run(store.flagged("g", existing={"garage"})) == {"garage"}
    assert asyncio.run(CatchAllLocations(file).flagged("g")) == {"garage"}  # dropped for good


def test_dropping_removes_the_flag_at_once(tmp_path: Path) -> None:
    store = CatchAllLocations(tmp_path / "catch-all.json")
    asyncio.run(store.set_flag("g", "garage", True))

    asyncio.run(store.drop("g", "garage"))

    assert asyncio.run(store.flagged("g")) == set()


def test_an_unreadable_file_reads_as_no_flags(tmp_path: Path) -> None:
    file = tmp_path / "catch-all.json"
    file.write_text("{not json", encoding="utf-8")

    assert asyncio.run(CatchAllLocations(file).flagged("g")) == set()
