"""The search index's snapshot and one index per group (spec #41, ticket #96)."""

from __future__ import annotations

import asyncio
import json
from pathlib import Path

import pytest
from search_fakes import FakeHomebox

from homebox_companion.search import SearchQuery, search
from homebox_companion.search.indexes import SearchIndexes
from homebox_companion.search.snapshot import FORMAT_VERSION

TOKEN = "token"


def _write(item: dict):
    from homebox_companion.homebox.client import HomeboxWrite

    return HomeboxWrite("item", item["id"], item)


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


@pytest.mark.asyncio
async def test_saves_never_overlap_on_the_snapshot_file(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    import time

    from homebox_companion.search import index as search_index

    writing, overlapped = [0], [False]
    real_write = search_index.write_snapshot

    def slow_write(path: Path, data: dict) -> None:
        writing[0] += 1
        overlapped[0] |= writing[0] > 1
        time.sleep(0.05)
        real_write(path, data)
        writing[0] -= 1

    monkeypatch.setattr(search_index, "write_snapshot", slow_write)
    homebox = _homebox()
    index = SearchIndexes(tmp_path).get("group-1")
    await index.refresh(homebox, TOKEN)

    async def write_then_save(name: str) -> None:
        await index.apply(homebox, TOKEN, _write(homebox.edit("drill", name=name)))
        await index.save()

    await asyncio.gather(write_then_save("Drill 1"), write_then_save("Drill 2"), index.save())

    assert not overlapped[0]
    assert SearchIndexes(tmp_path).get("group-1").items["drill"].name == "Drill 2"


@pytest.mark.asyncio
async def test_a_long_first_build_is_saved_as_it_goes_so_a_restart_keeps_what_was_indexed(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from homebox_companion.search import index as search_index

    monkeypatch.setattr(search_index, "SAVE_EVERY", 0.0)

    class _Gated(FakeHomebox):
        def __init__(self) -> None:
            super().__init__()
            self.gate = asyncio.Semaphore(0)

        async def get_item_paced(self, token: str, item_id: str) -> dict:
            await self.gate.acquire()
            return await super().get_item_paced(token, item_id)

    homebox = _Gated()
    for n in range(6):
        homebox.add_item(f"item-{n}", f"Item {n}")
    building = SearchIndexes(tmp_path).get("group-1")
    building.ensure_fresh(homebox, TOKEN)
    for _ in range(3):
        homebox.gate.release()
    for _ in range(200):
        await asyncio.sleep(0.005)
        if len(SearchIndexes(tmp_path).get("group-1").items) >= 2:
            break

    restarted = SearchIndexes(tmp_path).get("group-1")  # the server restarted mid-build
    kept = set(restarted.items)
    assert len(kept) >= 2
    assert not restarted.complete

    building.refresh(homebox, TOKEN).cancel()
    homebox.fetched.clear()
    for _ in range(6):
        homebox.gate.release()
    await restarted.refresh(homebox, TOKEN)
    assert set(homebox.fetched) == {f"item-{n}" for n in range(6)} - kept
