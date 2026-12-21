"""The search index's snapshot and one index per group (spec #41, ticket #96)."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from search_fakes import FakeHomebox

from homebox_companion.search import SearchQuery, search
from homebox_companion.search.indexes import SearchIndexes
from homebox_companion.search.snapshot import FORMAT_VERSION

TOKEN = "token"


def _homebox() -> FakeHomebox:
    homebox = FakeHomebox()
    homebox.add_location("loc-garage", "Garage")
    homebox.add_location("loc-shelf", "Shelf A", parent="loc-garage")
    homebox.add_tag("tag-tools", "Tools")
    homebox.add_item(
        "drill", "Drill", parent="loc-shelf", tags=("tag-tools",), image_id="att-1", fields={"Lent to": "Jonas"}
    )
    homebox.add_item("kettle", "Kettle", parent="loc-garage", archived=True)
    return homebox


@pytest.mark.asyncio
async def test_after_a_restart_the_snapshot_answers_at_once_and_the_next_refresh_fetches_nothing_unchanged(
    tmp_path: Path,
) -> None:
    homebox = _homebox()
    before = SearchIndexes(tmp_path).get("group-1")
    await before.refresh(homebox, TOKEN)
    homebox.fetched.clear()

    after = SearchIndexes(tmp_path).get("group-1")  # a fresh process

    assert [hit.item for hit in search(after, SearchQuery()).hits] == [
        hit.item for hit in search(before, SearchQuery()).hits
    ]
    assert after.path(after.items["drill"]) == before.path(before.items["drill"])
    assert after.tag_names(after.items["drill"]) == ["Tools"]
    assert after.status.updated_at == before.status.updated_at
    assert after.stale and after.complete
    await after.refresh(homebox, TOKEN)
    assert homebox.fetched == []


@pytest.mark.asyncio
async def test_a_snapshot_of_another_format_version_is_rebuilt(tmp_path: Path) -> None:
    homebox = _homebox()
    await SearchIndexes(tmp_path).get("group-1").refresh(homebox, TOKEN)
    snapshot = tmp_path / "group-1.json"
    data = json.loads(snapshot.read_text())
    snapshot.write_text(json.dumps({**data, "format": FORMAT_VERSION + 1}))
    homebox.fetched.clear()

    index = SearchIndexes(tmp_path).get("group-1")

    assert index.items == {} and not index.complete
    await index.refresh(homebox, TOKEN)
    assert sorted(homebox.fetched) == ["drill", "kettle"]


@pytest.mark.asyncio
async def test_each_group_has_its_own_index_and_snapshot(tmp_path: Path) -> None:
    home, office = _homebox(), FakeHomebox()
    office.add_item("printer", "Printer")
    indexes = SearchIndexes(tmp_path)

    await indexes.get("home").refresh(home, TOKEN)
    await indexes.get("office").refresh(office, TOKEN)

    assert sorted(i.name for i in indexes.get("home").items.values()) == ["Drill", "Kettle"]
    assert [i.name for i in indexes.get("office").items.values()] == ["Printer"]
    assert sorted(p.name for p in tmp_path.iterdir()) == ["home.json", "office.json"]
    with pytest.raises(ValueError):
        indexes.get("../escape")


@pytest.mark.asyncio
async def test_the_write_listener_updates_the_index_of_the_writers_group(tmp_path: Path) -> None:
    from homebox_companion.homebox.client import HomeboxWrite

    homebox = _homebox()
    indexes = SearchIndexes(tmp_path)
    await indexes.get("group-1").refresh(homebox, TOKEN)

    renamed = homebox.edit("drill", name="Bosch drill")
    await indexes.write_through(homebox, TOKEN, HomeboxWrite("item", "drill", renamed))  # ty: ignore[invalid-argument-type]

    assert indexes.get("group-1").items["drill"].name == "Bosch drill"


@pytest.mark.parametrize(
    "field",
    [
        {"type": "text", "textValue": "XK-22"},
        {"type": "number", "numberValue": 18},
        {"type": "number", "numberValue": 0},
        {"type": "boolean", "booleanValue": True},
        {"type": "boolean", "booleanValue": False},
        {"type": "text"},
    ],
)
def test_the_index_reads_custom_fields_as_the_item_page_does(field: dict) -> None:
    from homebox_companion.search.records import field_text
    from server.services.item_fields import field_text as item_page_field_text

    assert field_text(field) == item_page_field_text(field)
