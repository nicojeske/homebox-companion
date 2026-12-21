"""The chat tools ``create_location``, ``update_location`` and ``delete_location`` go through the
location service (spec #43, ticket #121): merge instead of drop, the move guard, the delete guard."""

from __future__ import annotations

import asyncio
from datetime import date
from pathlib import Path
from typing import Any

from search_fakes import FakeHomebox

from homebox_companion.mcp.executor import ToolExecutor
from server.services.location_tools import LocationTools

TODAY = date(2026, 12, 21)
ZONE = {"id": "f-zone", "type": "text", "name": "Zone", "textValue": "north", "numberValue": 0}


def _house() -> FakeHomebox:
    home = FakeHomebox()
    home.add_location("house", "House")
    home.add_location("garage", "Garage", parent="house", assetId="000-777", notes="North wall", fields=[dict(ZONE)])
    home.add_location("shelf", "Shelf B", parent="garage")
    home.add_location("attic", "Attic", parent="house")
    home.add_item("saw", "Hand saw", parent="shelf")
    return home


def _run(home: FakeHomebox, name: str, params: dict[str, Any], *, wired: bool = True):
    executor = ToolExecutor(home, locations=LocationTools() if wired else None)  # ty: ignore[invalid-argument-type]
    return asyncio.run(executor.execute(name, params, "t", today=TODAY))


def test_renaming_a_location_keeps_its_asset_id_notes_and_custom_field() -> None:
    home = _house()

    result = _run(home, "update_location", {"location_id": "garage", "name": "Workshop"})

    assert result.success, result.error
    saved = home.locations["garage"]
    assert saved["name"] == "Workshop"
    assert saved["assetId"] == "000-777"
    assert saved["notes"] == "North wall"
    assert saved["fields"][0]["textValue"] == "north"
    assert saved["parent"] == "house"


def test_moving_a_location_into_its_own_descendant_is_refused_with_a_reason() -> None:
    home = _house()

    result = _run(home, "update_location", {"location_id": "garage", "parent_id": "shelf"})

    assert not result.success
    assert result.error == "A location cannot be moved into itself or a place inside it"
    assert home.locations["garage"]["parent"] == "house"


def test_clear_parent_makes_a_location_top_level() -> None:
    home = _house()

    result = _run(home, "update_location", {"location_id": "attic", "clear_parent": True})

    assert result.success, result.error
    assert home.locations["attic"]["parent"] is None


def test_deleting_a_non_empty_location_is_refused_naming_the_counts() -> None:
    home = _house()
    home.add_item("saw2", "Other saw", parent="garage")

    result = _run(home, "delete_location", {"location_id": "garage"})

    assert not result.success
    assert result.error == "Garage still holds 1 item and 1 sub-location"
    assert "garage" in home.locations


def test_deleting_an_empty_location_deletes_it() -> None:
    home = _house()

    result = _run(home, "delete_location", {"location_id": "attic"})

    assert result.success, result.error
    assert "attic" not in home.locations


def test_creating_under_a_missing_parent_is_refused_and_under_a_real_one_works() -> None:
    home = _house()

    refused = _run(home, "create_location", {"name": "Drawer", "parent_id": "nope"})
    made = _run(home, "create_location", {"name": "Drawer", "parent_id": "shelf"})

    assert not refused.success
    assert made.success, made.error
    assert any(loc["name"] == "Drawer" and loc["parent"] == "shelf" for loc in home.locations.values())


def test_without_a_location_service_the_tools_fail_with_a_reason() -> None:
    result = _run(_house(), "delete_location", {"location_id": "attic"}, wired=False)

    assert not result.success
    assert "not available" in result.error


def _flagged_house(tmp_path: Path) -> tuple[Any, LocationTools]:
    from unittest.mock import AsyncMock, MagicMock

    from server.services.catch_all import CatchAllLocations

    store = CatchAllLocations(tmp_path / "catch-all.json")
    asyncio.run(store.set_flag("group-1", "garage", True))
    client = MagicMock()
    client.current_group_id = AsyncMock(return_value="group-1")
    client.list_locations = AsyncMock(
        return_value=[{"id": "house", "name": "House"}, {"id": "garage", "name": "Garage"}]
    )
    client.get_location = AsyncMock(
        return_value={"id": "house", "name": "House", "children": [{"id": "garage", "name": "Garage"}]}
    )
    return client, LocationTools(lambda: store)


def test_list_locations_and_get_location_report_the_catch_all_flag(tmp_path: Path) -> None:
    client, tools = _flagged_house(tmp_path)
    executor = ToolExecutor(client, locations=tools)

    listed = asyncio.run(executor.execute("list_locations", {}, "t", today=TODAY))
    assert [(loc["id"], loc["catchAll"]) for loc in listed.data] == [("house", False), ("garage", True)]

    got = asyncio.run(executor.execute("get_location", {"location_id": "house"}, "t", today=TODAY))
    assert got.data["catchAll"] is False
    assert got.data["children"][0]["catchAll"] is True


def test_a_chat_read_drops_the_flag_of_a_location_that_no_longer_exists(tmp_path: Path) -> None:
    client, tools = _flagged_house(tmp_path)
    from server.services.catch_all import CatchAllLocations

    store = tools._catch_all()  # ty: ignore[call-non-callable]
    assert isinstance(store, CatchAllLocations)
    asyncio.run(store.set_flag("group-1", "vanished", True))
    executor = ToolExecutor(client, locations=tools)

    asyncio.run(executor.execute("list_locations", {"filter_children": True}, "t", today=TODAY))

    assert asyncio.run(store.flagged("group-1")) == {"garage"}


def test_there_is_no_chat_tool_that_sets_the_flag() -> None:
    from homebox_companion.mcp.tools import get_tools

    assert not [t.name for t in get_tools() if "catch" in t.name or "flag" in t.name]
