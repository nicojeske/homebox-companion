"""AssetIdReader against a stand-in Homebox.

The stand-in mirrors how Homebox 0.26.1 answers the two calls the reader makes; see
``tests/test_asset_id_rule_live.py`` for the live probe these behaviours come from:

- ``GET /entities`` lists items only, or locations only with ``isLocation=true``,
  leaves archived entities out unless ``includeArchived=true``, sorts ascending by
  asset ID with ``orderBy=assetId``, and pages with offset ``(page - 1) * pageSize``.
- Asset IDs of 0 or below serialize as ``""``.
- ``GET /assets/{id}`` returns every entity holding that asset ID, whatever its kind.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import pytest

from server.services.asset_id_reader import AssetIdHolder, AssetIdReader, HighestAssetIds


@dataclass
class _Entity:
    id: str
    name: str
    asset_id: int
    is_location: bool = False
    archived: bool = False

    def summary(self) -> dict[str, Any]:
        high, low = divmod(self.asset_id, 1000)
        return {
            "id": self.id,
            "name": self.name,
            "assetId": f"{high:03d}-{low:03d}" if self.asset_id > 0 else "",
            "archived": self.archived,
            "entityType": {"isLocation": self.is_location},
        }


class _FakeHomebox:
    """Stand-in for HomeboxClient's list_items and find_by_asset_id."""

    def __init__(self, *entities: _Entity) -> None:
        self.entities = list(entities)
        self.list_calls = 0

    async def list_items(
        self,
        token: str,
        *,
        is_location: bool | None = None,
        include_archived: bool = False,
        order_by: str | None = None,
        page: int | None = None,
        page_size: int | None = None,
    ) -> dict[str, Any]:
        self.list_calls += 1
        assert order_by == "assetId"
        assert page is not None
        assert page_size is not None
        rows = [e for e in self.entities if e.is_location == bool(is_location) and (include_archived or not e.archived)]
        rows.sort(key=lambda e: e.asset_id)
        start = (page - 1) * page_size
        return {
            "items": [e.summary() for e in rows[start : start + page_size]],
            "page": page,
            "pageSize": page_size,
            "total": len(rows),
        }

    async def find_by_asset_id(self, token: str, asset_id: str) -> list[dict[str, Any]]:
        number = int(asset_id.replace("-", ""))
        return [e.summary() for e in self.entities if e.asset_id == number]


def _reader(homebox: _FakeHomebox) -> AssetIdReader:
    return AssetIdReader(homebox)  # ty: ignore[invalid-argument-type]


@pytest.mark.asyncio
async def test_highest_spans_items_locations_and_archived_items() -> None:
    homebox = _FakeHomebox(
        _Entity("i1", "Drill", 1281),
        _Entity("i2", "Old saw", 1400, archived=True),
        _Entity("l1", "Garage", 999_234, is_location=True),
        _Entity("l2", "Shed", 999_001, is_location=True),
    )

    highs = await _reader(homebox).highest("token")

    assert highs == HighestAssetIds(highest=999_234, highest_tag_number=1400)


@pytest.mark.asyncio
async def test_highest_tag_number_skips_the_automatic_zone() -> None:
    homebox = _FakeHomebox(
        _Entity("i0", "No ID", 0),
        *[_Entity(f"t{n}", f"Tagged {n}", n) for n in range(1, 40)],
        _Entity("edge", "Last tag", 998_999),
        *[_Entity(f"a{n}", f"Auto {n}", 999_000 + n) for n in range(25)],
        _Entity("l1", "Attic", 500, is_location=True),
    )

    highs = await _reader(homebox).highest("token")

    assert highs == HighestAssetIds(highest=999_024, highest_tag_number=998_999)


@pytest.mark.asyncio
async def test_highest_is_zero_when_nothing_holds_an_asset_id() -> None:
    homebox = _FakeHomebox(_Entity("i0", "No ID", 0), _Entity("l0", "Room", 0, is_location=True))

    highs = await _reader(homebox).highest("token")

    assert highs == HighestAssetIds(highest=0, highest_tag_number=0)


@pytest.mark.asyncio
async def test_highest_tag_number_is_zero_when_everything_is_automatic() -> None:
    homebox = _FakeHomebox(
        _Entity("i0", "No ID", 0),
        _Entity("a1", "Auto", 999_300),
        _Entity("l1", "Room", 999_000, is_location=True),
    )

    highs = await _reader(homebox).highest("token")

    assert highs == HighestAssetIds(highest=999_300, highest_tag_number=0)


@pytest.mark.asyncio
async def test_highest_reads_a_large_inventory_without_paging_through_it() -> None:
    homebox = _FakeHomebox(
        *[_Entity(f"t{n}", f"Tagged {n}", n) for n in range(1, 5001)],
        *[_Entity(f"a{n}", f"Auto {n}", 999_000 + n) for n in range(1, 301)],
    )

    highs = await _reader(homebox).highest("token")

    assert highs == HighestAssetIds(highest=999_300, highest_tag_number=5000)
    # Two lists, each a handful of calls plus a binary search, far below 5,300 entities.
    assert homebox.list_calls <= 40


@pytest.mark.asyncio
async def test_holder_finds_an_item() -> None:
    homebox = _FakeHomebox(_Entity("i1", "Drill", 1281), _Entity("i2", "Saw", 1282))

    holder = await _reader(homebox).holder("token", 1281)

    assert holder == AssetIdHolder(id="i1", name="Drill", is_location=False)


@pytest.mark.asyncio
async def test_holder_finds_a_location_and_an_archived_item() -> None:
    homebox = _FakeHomebox(
        _Entity("l1", "Garage", 999_001, is_location=True),
        _Entity("i2", "Old saw", 1400, archived=True),
    )
    reader = _reader(homebox)

    assert await reader.holder("token", 999_001) == AssetIdHolder(id="l1", name="Garage", is_location=True)
    assert await reader.holder("token", 1400) == AssetIdHolder(id="i2", name="Old saw", is_location=False)


@pytest.mark.asyncio
async def test_holder_is_none_when_nobody_holds_the_asset_id() -> None:
    homebox = _FakeHomebox(_Entity("i1", "Drill", 1281))

    assert await _reader(homebox).holder("token", 1282) is None


@pytest.mark.asyncio
async def test_holder_leaves_out_the_entity_being_written() -> None:
    homebox = _FakeHomebox(_Entity("i1", "Drill", 1281))
    reader = _reader(homebox)

    assert await reader.holder("token", 1281, exclude_id="i1") is None


@pytest.mark.asyncio
@pytest.mark.parametrize("unheld", [0, -1])
async def test_holder_is_none_for_no_asset_id(unheld: int) -> None:
    homebox = _FakeHomebox(_Entity("i0", "No ID", 0))

    assert await _reader(homebox).holder("token", unheld) is None
