"""Live probe for the Asset ID rule (spec #38, ticket #60, ADR 0002).

Question: what is the cheapest reliable way to read (a) Homebox's highest asset ID
across all items, locations and archived items and (b) its highest asset ID inside the
tag range (000-001 to 998-999)? And can a location holding an asset ID be found by
looking the asset ID up?

Findings against Homebox 0.26.1 (the tests below; matches Homebox's
``repo_entities.go`` and ``v1_ctrl_assets.go`` at v0.26.1):

- ``GET /entities?orderBy=assetId`` sorts by asset ID, ascending only (there is no
  descending option). Entities without an asset ID serialize it as ``""`` and sort first.
- ``/entities`` lists items only by default and locations only with ``isLocation=true``;
  no single call lists both. Archived entities are left out unless
  ``includeArchived=true``, for items and locations alike.
- ``GET /assets/{id}`` returns every entity holding that asset ID: items, locations and
  archived items, each with ``entityType.isLocation``.

Chosen approach (``server/services/asset_id_reader.py``): read the items list and the
locations list, both with ``includeArchived=true&orderBy=assetId``. In each, the last
entry (``page=total, pageSize=1``) is the highest asset ID, and the highest tag number
is the last entry below 999-000, found by binary search over ``pageSize=1`` pages. That
is O(log n) small calls, never a walk through every entity, so the reader keeps no cache
and companion writes have nothing to invalidate. The holder lookup is ``/assets/{id}``.

Run with: uv run pytest -m live tests/test_asset_id_rule_live.py
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import pytest
import pytest_asyncio

from homebox_companion import HomeboxClient, ItemCreate
from server.services.asset_id_reader import AssetIdHolder, AssetIdReader, HighestAssetIds

pytestmark = pytest.mark.live

# Chosen near the top of each zone so they dominate the demo data (000-001 to 000-006).
ARCHIVED_TAG_NUMBER = 998_990
AUTOMATIC_ITEM_ID = 999_980
LOCATION_ID = 999_990


@dataclass
class _Probe:
    client: HomeboxClient
    token: str
    archived_item: dict[str, Any]
    automatic_item: dict[str, Any]
    location: dict[str, Any]


def _dashed(number: int) -> str:
    high, low = divmod(number, 1000)
    return f"{high:03d}-{low:03d}"


async def _set_asset_id(
    client: HomeboxClient, token: str, entity_id: str, number: int, **fields: Any
) -> dict[str, Any]:
    """Write an asset ID onto an entity (Homebox's PUT is a full replace, so echo it back)."""
    current = await client.get_item(token, entity_id)
    payload = {
        "id": entity_id,
        "name": current["name"],
        "quantity": current.get("quantity", 1),
        "parentId": (current.get("parent") or {}).get("id"),
        "assetId": _dashed(number),
        **fields,
    }
    return await client.update_item(token, entity_id, payload)


@pytest_asyncio.fixture
async def probe(
    homebox_api_url: str,
    homebox_credentials: tuple[str, str],
    cleanup_items: list[str],
    cleanup_locations: list[str],
):
    """An archived item with a tag number, an item in the automatic zone, and a location.

    Everything is created before any asset ID is set: Homebox gives each new entity the
    highest asset ID + 1, so creating after setting would land on our numbers.
    """
    async with HomeboxClient(base_url=homebox_api_url) as client:
        token = (await client.login(*homebox_credentials))["token"]
        parent_id = (await client.list_locations(token))[0]["id"]

        archived = await client.create_item(token, ItemCreate(name="Asset ID probe archived", parentId=parent_id))
        cleanup_items.append(archived["id"])
        automatic = await client.create_item(token, ItemCreate(name="Asset ID probe automatic", parentId=parent_id))
        cleanup_items.append(automatic["id"])
        location = await client.create_location(token, "Asset ID probe location")
        cleanup_locations.append(location["id"])

        archived = await _set_asset_id(client, token, archived["id"], ARCHIVED_TAG_NUMBER, archived=True)
        automatic = await _set_asset_id(client, token, automatic["id"], AUTOMATIC_ITEM_ID)
        location = await _set_asset_id(client, token, location["id"], LOCATION_ID)

        yield _Probe(client, token, archived, automatic, location)


def _asset_ids(response: dict[str, Any]) -> list[str]:
    return [entity["assetId"] for entity in response["items"]]


@pytest.mark.asyncio
async def test_entities_sort_ascending_by_asset_id_per_kind_with_archived_opt_in(
    probe: _Probe,
) -> None:
    client, token = probe.client, probe.token

    items = await client.list_items(token, order_by="assetId", page_size=1000)
    with_archived = await client.list_items(token, order_by="assetId", include_archived=True, page_size=1000)
    locations = await client.list_items(
        token, order_by="assetId", include_archived=True, is_location=True, page_size=1000
    )

    # Items only by default, and archived items only on request.
    assert _dashed(AUTOMATIC_ITEM_ID) in _asset_ids(items)
    assert _dashed(ARCHIVED_TAG_NUMBER) not in _asset_ids(items)
    assert _dashed(LOCATION_ID) not in _asset_ids(items)
    assert _dashed(ARCHIVED_TAG_NUMBER) in _asset_ids(with_archived)
    assert _dashed(LOCATION_ID) in _asset_ids(locations)

    # Ascending by asset ID, "" (no asset ID) first, so the highest is last.
    for listing in (with_archived, locations):
        numbers = [int(a.replace("-", "") or 0) for a in _asset_ids(listing)]
        assert numbers == sorted(numbers)
    assert _asset_ids(with_archived)[-1] == _dashed(AUTOMATIC_ITEM_ID)
    assert _asset_ids(locations)[-1] == _dashed(LOCATION_ID)

    # Paging addresses one entry by index: page=total, pageSize=1 is the highest.
    total = with_archived["total"]
    last = await client.list_items(token, order_by="assetId", include_archived=True, page=total, page_size=1)
    assert _asset_ids(last) == [_dashed(AUTOMATIC_ITEM_ID)]


@pytest.mark.asyncio
async def test_assets_lookup_finds_locations_and_archived_items(probe: _Probe) -> None:
    client, token = probe.client, probe.token

    location_hits = await client.find_by_asset_id(token, _dashed(LOCATION_ID))
    archived_hits = await client.find_by_asset_id(token, _dashed(ARCHIVED_TAG_NUMBER))

    assert [(e["id"], e["entityType"]["isLocation"]) for e in location_hits] == [(probe.location["id"], True)]
    assert [(e["id"], e["archived"]) for e in archived_hits] == [(probe.archived_item["id"], True)]
    assert await client.find_by_asset_id(token, _dashed(ARCHIVED_TAG_NUMBER + 1)) == []


@pytest.mark.asyncio
async def test_reader_reads_highest_and_highest_tag_number(probe: _Probe) -> None:
    highs = await AssetIdReader(probe.client).highest(probe.token)

    assert highs == HighestAssetIds(highest=LOCATION_ID, highest_tag_number=ARCHIVED_TAG_NUMBER)


@pytest.mark.asyncio
async def test_reader_names_the_holder_of_an_asset_id(probe: _Probe) -> None:
    reader = AssetIdReader(probe.client)

    assert await reader.holder(probe.token, LOCATION_ID) == AssetIdHolder(
        id=probe.location["id"], name="Asset ID probe location", is_location=True
    )
    assert await reader.holder(probe.token, ARCHIVED_TAG_NUMBER) == AssetIdHolder(
        id=probe.archived_item["id"], name="Asset ID probe archived", is_location=False
    )
    assert await reader.holder(probe.token, ARCHIVED_TAG_NUMBER + 1) is None
    assert await reader.holder(probe.token, ARCHIVED_TAG_NUMBER, exclude_id=probe.archived_item["id"]) is None
