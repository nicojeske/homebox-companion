"""The search index (spec #41, ticket #96): build, refresh, write-through and Recently added.

Built from ``FakeHomebox`` (tests/search_fakes.py), which answers in Homebox 0.26.1's shapes
and counts the reads, so "no item refetch" is asserted by counting.
"""

from __future__ import annotations

import asyncio

import pytest
from search_fakes import FakeHomebox

from homebox_companion.core.exceptions import HomeboxAPIError
from homebox_companion.homebox.client import HomeboxWrite
from homebox_companion.search import SearchIndex, SearchQuery, search
from homebox_companion.search import index as search_index

TOKEN = "token"


def _names(index: SearchIndex, query: SearchQuery | None = None) -> list[str]:
    return [hit.item.name for hit in search(index, query or SearchQuery()).hits]


def _garage() -> FakeHomebox:
    homebox = FakeHomebox()
    homebox.add_location("loc-garage", "Garage")
    homebox.add_location("loc-shelf", "Shelf A", parent="loc-garage")
    homebox.add_location("loc-box", "Box 3", parent="loc-shelf")
    homebox.add_tag("tag-tools", "Tools")
    return homebox


@pytest.mark.asyncio
async def test_a_build_lists_every_item_recently_added_first_with_path_tags_and_state_inputs() -> None:
    homebox = _garage()
    homebox.add_item("old", "Old kettle", parent="loc-garage", archived=True, fields={"Gone reason": "Sold"})
    homebox.add_item(
        "drill",
        "Cordless drill",
        parent="loc-box",
        tags=("tag-tools",),
        image_id="att-1",
        assetId="000-012",
        quantity=2,
        fields={"Lent to": "Jonas", "Barcode": "4006381333931"},
    )
    index = SearchIndex("group-1")

    await index.refresh(homebox, TOKEN)

    result = search(index, SearchQuery())
    assert [hit.item.name for hit in result.hits] == ["Cordless drill", "Old kettle"]
    assert result.total == 2
    drill = result.hits[0].item
    assert [loc.name for loc in index.path(drill)] == ["Garage", "Shelf A", "Box 3"]
    assert index.tag_names(drill) == ["Tools"]
    assert (drill.image_id, drill.asset_id, drill.quantity) == ("att-1", "000-012", 2)
    assert drill.field("Lent to") == "Jonas"
    assert drill.field("Barcode") == "4006381333931"
    assert result.hits[1].item.gone
    assert homebox.calls["list_items"] == 1
    assert sorted(homebox.fetched) == ["drill", "old"]
    assert homebox.calls["get_item_paced"] == 2


@pytest.mark.asyncio
async def test_recently_added_pages_fifty_at_a_time_with_the_total() -> None:
    homebox = _garage()
    for n in range(120):
        homebox.add_item(f"item-{n}", f"Item {n:03d}", parent="loc-garage")
    index = SearchIndex("group-1")
    await index.refresh(homebox, TOKEN)

    first = search(index, SearchQuery())
    third = search(index, SearchQuery(offset=100, limit=50))

    assert first.total == third.total == 120
    assert [hit.item.name for hit in first.hits][:2] == ["Item 119", "Item 118"]
    assert len(first.hits) == 50
    assert [hit.item.name for hit in third.hits] == [f"Item {n:03d}" for n in range(19, -1, -1)]


@pytest.mark.asyncio
async def test_a_refresh_refetches_only_changed_items_adds_new_ones_and_drops_deleted_ones() -> None:
    homebox = _garage()
    for item_id in ("drill", "saw", "kettle", "lamp"):
        homebox.add_item(item_id, item_id.title(), parent="loc-garage", image_id=f"att-{item_id}")
    index = SearchIndex("group-1")
    await index.refresh(homebox, TOKEN)
    homebox.fetched.clear()

    homebox.edit("drill", name="Bosch drill")  # updatedAt moves
    homebox.set_photo("saw", "att-saw-2")  # only imageId moves
    homebox.set_photo("lamp", None)  # the primary photo deleted
    del homebox.items["kettle"]
    homebox.add_item("ladder", "Ladder", parent="loc-garage")
    await index.refresh(homebox, TOKEN)

    assert sorted(homebox.fetched) == ["drill", "ladder", "lamp", "saw"]
    assert sorted(_names(index)) == ["Bosch drill", "Ladder", "Lamp", "Saw"]
    assert index.items["saw"].image_id == "att-saw-2"
    assert index.items["lamp"].image_id is None


@pytest.mark.asyncio
async def test_renaming_a_location_or_a_tag_reaches_every_item_without_refetching_items() -> None:
    homebox = _garage()
    homebox.add_item("drill", "Drill", parent="loc-box", tags=("tag-tools",))
    homebox.add_item("saw", "Saw", parent="loc-shelf", tags=("tag-tools",))
    index = SearchIndex("group-1")
    await index.refresh(homebox, TOKEN)
    homebox.fetched.clear()

    homebox.rename_location("loc-garage", "Workshop")
    homebox.add_tag("tag-tools", "Werkzeug")
    await index.refresh(homebox, TOKEN)

    assert homebox.fetched == []
    assert [loc.name for loc in index.path(index.items["drill"])] == ["Workshop", "Shelf A", "Box 3"]
    assert [loc.name for loc in index.path(index.items["saw"])] == ["Workshop", "Shelf A"]
    assert index.tag_names(index.items["drill"]) == index.tag_names(index.items["saw"]) == ["Werkzeug"]


@pytest.mark.asyncio
async def test_two_concurrent_refreshes_run_as_one() -> None:
    homebox = _garage()
    homebox.add_item("drill", "Drill")
    index = SearchIndex("group-1")

    first, second = index.refresh(homebox, TOKEN), index.refresh(homebox, TOKEN)
    await asyncio.gather(first, second)

    assert first is second
    assert homebox.calls["list_items"] == 1
    assert homebox.fetched == ["drill"]


class _GatedHomebox(FakeHomebox):
    """Holds every full fetch until the test lets it through, to look at a build half-way."""

    def __init__(self) -> None:
        super().__init__()
        self.gate = asyncio.Semaphore(0)

    async def get_item_paced(self, token: str, item_id: str) -> dict:
        await self.gate.acquire()
        return await super().get_item_paced(token, item_id)


async def _until(condition, *, steps: int = 200) -> None:
    for _ in range(steps):
        if condition():
            return
        await asyncio.sleep(0)
    raise AssertionError("condition never held")


@pytest.mark.asyncio
async def test_during_the_first_build_the_status_counts_indexed_of_total_and_search_answers_from_them() -> None:
    homebox = _GatedHomebox()
    for n in range(5):
        homebox.add_item(f"item-{n}", f"Item {n}")
    index = SearchIndex("group-1")

    assert index.status.building is False
    index.ensure_fresh(homebox, TOKEN)
    for _ in range(2):
        homebox.gate.release()
    await _until(lambda: len(index.items) == 2)

    status = index.status
    assert (status.building, status.refreshing, status.indexed, status.total) == (True, True, 2, 5)
    assert status.updated_at is None
    assert _names(index) == ["Item 4", "Item 3"]  # newest are fetched first

    for _ in range(3):
        homebox.gate.release()
    await index.refresh(homebox, TOKEN)
    done = index.status
    assert (done.building, done.refreshing, done.indexed, done.total) == (False, False, 5, 5)
    assert done.updated_at is not None
    assert index.stale is False


@pytest.mark.asyncio
async def test_during_the_first_build_typed_searches_rebuild_the_word_index_at_most_once_a_second(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from homebox_companion.search import matching

    built: list[int] = []

    class _Counted(matching.Corpus):
        def __init__(self, index, words_cache=None) -> None:
            built.append(len(index.items))
            super().__init__(index, words_cache)

    monkeypatch.setattr(search_index, "Corpus", _Counted)
    homebox = _GatedHomebox()
    for n in range(6):
        homebox.add_item(f"item-{n}", f"Item {n}")
    index = SearchIndex("group-1")
    index.ensure_fresh(homebox, TOKEN)

    for fetched in range(1, 6):
        homebox.gate.release()
        await _until(lambda fetched=fetched: len(index.items) == fetched)
        assert search(index, SearchQuery(q="item")).total >= 1
    assert built == [1]

    homebox.gate.release()
    await index.refresh(homebox, TOKEN)
    assert search(index, SearchQuery(q="item")).total == 6  # done building: up to date at once
    assert built == [1, 6]


@pytest.mark.asyncio
async def test_a_failed_refresh_leaves_the_index_stale_for_the_next_request() -> None:
    class _Down(FakeHomebox):
        async def list_items(self, token: str, **kwargs) -> dict:
            raise ConnectionError("Homebox is down")

    index = SearchIndex("group-1")

    await index.refresh(_Down(), TOKEN)

    assert index.stale is True
    assert index.status.refreshing is False


@pytest.mark.asyncio
async def test_after_a_failed_refresh_requests_wait_before_trying_again_but_an_explicit_refresh_runs_at_once(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    class _Down(FakeHomebox):
        async def list_items(self, token: str, **kwargs) -> dict:
            self.calls["list_items"] += 1
            raise ConnectionError("Homebox is down")

    homebox = _Down()
    index = SearchIndex("group-1")
    await index.refresh(homebox, TOKEN)

    for _ in range(3):
        index.ensure_fresh(homebox, TOKEN)
        await asyncio.sleep(0)
    assert homebox.calls["list_items"] == 1

    await index.refresh(homebox, TOKEN)
    assert homebox.calls["list_items"] == 2

    monkeypatch.setattr(search_index, "RETRY_AFTER_FAILURE", 0.0)
    index.ensure_fresh(homebox, TOKEN)
    await index.refresh(homebox, TOKEN)
    assert homebox.calls["list_items"] == 3


@pytest.mark.asyncio
async def test_a_refresh_that_fails_on_one_item_leaves_no_fetch_running_behind_it() -> None:
    class _OneBroken(FakeHomebox):
        async def get_item_paced(self, token: str, item_id: str) -> dict:
            if item_id == "item-19":  # the newest: fetched first
                raise HomeboxAPIError(message="Get item failed with 500", context={"status_code": 500})
            await asyncio.sleep(0)
            return await super().get_item_paced(token, item_id)

    homebox = _OneBroken()
    for n in range(20):
        homebox.add_item(f"item-{n}", f"Item {n}")
    index = SearchIndex("group-1")

    await index.refresh(homebox, TOKEN)
    fetched = len(homebox.fetched)
    for _ in range(50):
        await asyncio.sleep(0)

    assert len(homebox.fetched) == fetched
    assert index.status.indexed >= 0
    assert index.stale is True


# -- write-through: what the client's write listener hands the index ---------------------------


async def _built(homebox: FakeHomebox) -> SearchIndex:
    index = SearchIndex("group-1")
    await index.refresh(homebox, TOKEN)
    homebox.fetched.clear()
    homebox.calls.clear()
    return index


@pytest.mark.asyncio
async def test_a_companion_write_updates_that_item_from_the_response_without_refetching() -> None:
    homebox = _garage()
    homebox.add_item("drill", "Drill", parent="loc-garage")
    index = await _built(homebox)

    created = homebox.add_item("saw", "Saw", parent="loc-box", tags=("tag-tools",))
    await index.apply(homebox, TOKEN, HomeboxWrite("item", "saw", created))
    moved = homebox.edit("drill", name="Bosch drill", parent_id="loc-shelf", tag_ids=["tag-tools"])
    await index.apply(homebox, TOKEN, HomeboxWrite("item", "drill", moved))
    gone = homebox.edit("drill", archived=True, fields=[{"name": "Gone reason", "type": "text", "textValue": "Lost"}])
    await index.apply(homebox, TOKEN, HomeboxWrite("item", "drill", gone))

    assert homebox.fetched == []
    assert _names(index) == ["Saw", "Bosch drill"]
    drill = index.items["drill"]
    assert [loc.name for loc in index.path(drill)] == ["Garage", "Shelf A"]
    assert index.tag_names(drill) == ["Tools"]
    assert drill.gone and drill.field("Gone reason") == "Lost"


@pytest.mark.asyncio
async def test_a_photo_deletion_refetches_the_one_item_and_a_delete_removes_it() -> None:
    homebox = _garage()
    homebox.add_item("drill", "Drill", image_id="att-1")
    homebox.add_item("saw", "Saw")
    index = await _built(homebox)

    homebox.set_photo("drill", None)
    await index.apply(homebox, TOKEN, HomeboxWrite("item", "drill"))
    del homebox.items["saw"]
    await index.apply(homebox, TOKEN, HomeboxWrite("item_deleted", "saw"))

    assert homebox.fetched == ["drill"]
    assert index.items["drill"].image_id is None
    assert _names(index) == ["Drill"]


@pytest.mark.asyncio
async def test_tag_and_location_writes_reload_their_list_and_reach_every_item() -> None:
    homebox = _garage()
    homebox.add_item("drill", "Drill", parent="loc-box", tags=("tag-tools",))
    index = await _built(homebox)

    homebox.add_tag("tag-tools", "Werkzeug")
    await index.apply(homebox, TOKEN, HomeboxWrite("tag", "tag-tools", {"id": "tag-tools", "name": "Werkzeug"}))
    homebox.rename_location("loc-shelf", "Shelf B")
    await index.apply(homebox, TOKEN, HomeboxWrite("location", "loc-shelf"))
    # An Asset ID written to a location goes through the item PUT: its response is a location.
    homebox.rename_location("loc-box", "Box 4")
    location = {"id": "loc-box", "name": "Box 4", "entityType": {"isLocation": True}}
    await index.apply(homebox, TOKEN, HomeboxWrite("item", "loc-box", location))

    drill = index.items["drill"]
    assert index.tag_names(drill) == ["Werkzeug"]
    assert [loc.name for loc in index.path(drill)] == ["Garage", "Shelf B", "Box 4"]
    assert "loc-box" not in index.items
    assert homebox.fetched == []


@pytest.mark.asyncio
async def test_writes_during_a_refresh_are_not_undone_by_it() -> None:
    homebox = _GatedHomebox()
    homebox.add_location("loc-garage", "Garage")
    homebox.add_item("drill", "Drill")
    index = SearchIndex("group-1")
    refresh = index.refresh(homebox, TOKEN)
    await _until(lambda: index.status.total == 1)

    # Made after the listing: the refresh must neither drop the new item nor overwrite the edit.
    created = homebox.add_item("saw", "Saw")
    await index.apply(homebox, TOKEN, HomeboxWrite("item", "saw", created))
    edited = homebox.edit("drill", name="Bosch drill")
    await index.apply(homebox, TOKEN, HomeboxWrite("item", "drill", edited))
    homebox.items["drill"]["name"] = "Drill"  # the refresh's fetch reads an older copy
    homebox.gate.release()
    await refresh

    assert sorted(_names(index)) == ["Bosch drill", "Saw"]


@pytest.mark.asyncio
async def test_each_location_counts_its_items_and_nested_ones_but_not_gone_ones() -> None:
    homebox = _garage()
    homebox.add_location("loc-attic", "Attic")
    homebox.add_item("drill", "Drill", parent="loc-box")
    homebox.add_item("saw", "Saw", parent="loc-shelf")
    homebox.add_item("hammer", "Hammer", parent="loc-garage")
    homebox.add_item("kettle", "Kettle", parent="loc-box", archived=True)
    index = await _built(homebox)

    entries = {entry.location.name: entry for entry in index.location_entries()}

    assert {name: entry.item_count for name, entry in entries.items()} == {
        "Garage": 3,
        "Shelf A": 2,
        "Box 3": 1,
        "Attic": 0,
    }
    assert [loc.name for loc in entries["Box 3"].path] == ["Garage", "Shelf A", "Box 3"]


@pytest.mark.asyncio
async def test_a_later_refresh_is_not_a_build_and_keeps_counting_the_indexed_items() -> None:
    homebox = _GatedHomebox()
    homebox.add_item("drill", "Drill")
    index = SearchIndex("group-1")
    homebox.gate.release()
    await index.refresh(homebox, TOKEN)

    homebox.edit("drill", name="Bosch drill")
    refresh = index.refresh(homebox, TOKEN)
    await asyncio.sleep(0)

    status = index.status
    assert (status.building, status.refreshing, status.indexed, status.total) == (False, True, 1, 1)
    homebox.gate.release()
    await refresh


# -- items inside a container item ------------------------------------------------------------


def _basement_with_a_toolbox() -> FakeHomebox:
    homebox = FakeHomebox()
    homebox.add_location("loc-basement", "Basement")
    homebox.add_location("loc-shelf", "Shelf A", parent="loc-basement")
    homebox.add_location("loc-kitchen", "Kitchen")
    homebox.add_item("toolbox", "Red toolbox", parent="loc-shelf")
    homebox.add_item("bits", "Drill bits", parent="toolbox")
    homebox.add_item("old-bits", "Worn bits", parent="toolbox", archived=True)
    return homebox


@pytest.mark.asyncio
async def test_an_item_in_a_container_item_has_the_location_path_then_the_container() -> None:
    index = await _built(_basement_with_a_toolbox())

    assert [segment.name for segment in index.path(index.items["bits"])] == ["Basement", "Shelf A", "Red toolbox"]
    assert "toolbox" not in index.locations
    hit = search(index, SearchQuery(q="shelf bits")).hits[0]
    assert hit.item.id == "bits"


@pytest.mark.asyncio
async def test_the_location_filter_and_places_counts_follow_a_container_item_to_its_location() -> None:
    index = await _built(_basement_with_a_toolbox())

    assert sorted(_names(index, SearchQuery(location="loc-basement"))) == ["Drill bits", "Red toolbox", "Worn bits"]
    assert sorted(_names(index, SearchQuery(location="loc-shelf"))) == ["Drill bits", "Red toolbox", "Worn bits"]
    assert _names(index, SearchQuery(location="loc-kitchen")) == []
    counts = {entry.location.name: entry.item_count for entry in index.location_entries()}
    assert counts == {"Basement": 2, "Shelf A": 2, "Kitchen": 0}  # the gone one isn't counted


@pytest.mark.asyncio
async def test_a_write_into_a_container_item_invents_no_location() -> None:
    homebox = _basement_with_a_toolbox()
    homebox.add_item("tape", "Tape", parent="loc-kitchen")
    index = await _built(homebox)

    moved = homebox.edit("tape", parent_id="toolbox")
    await index.apply(homebox, TOKEN, HomeboxWrite("item", "tape", moved))

    assert sorted(index.locations) == ["loc-basement", "loc-kitchen", "loc-shelf"]
    assert [segment.name for segment in index.path(index.items["tape"])] == ["Basement", "Shelf A", "Red toolbox"]


@pytest.mark.asyncio
async def test_a_write_naming_a_location_made_since_the_last_refresh_reloads_the_tree() -> None:
    homebox = _basement_with_a_toolbox()
    homebox.add_item("tape", "Tape", parent="loc-kitchen")
    index = await _built(homebox)

    homebox.add_location("loc-drawer", "Drawer", parent="loc-kitchen")  # made outside the companion
    moved = homebox.edit("tape", parent_id="loc-drawer")
    await index.apply(homebox, TOKEN, HomeboxWrite("item", "tape", moved))

    assert [segment.name for segment in index.path(index.items["tape"])] == ["Kitchen", "Drawer"]
