"""Probes before building the search index (spec #41, ticket #94), against Homebox 0.26.1.

The index (ADR 0001) pages through ``GET /entities`` summaries and re-fetches an item in full
only when its ``updatedAt`` changed. These tests check what that rests on.

**1. What moves ``updatedAt``** (``GET /entities/{id}`` and the summary agree to the nanosecond):

- Every ``PUT /entities/{id}`` sets a new, later ``updatedAt``: adding a custom field,
  changing its value, changing the Tags, moving the item, archiving it. Even a PUT that
  changes nothing does (every companion write is a PUT, so each one moves it).
- **Photo changes don't.** Uploading a photo, uploading a second one, making another photo
  primary and deleting the primary leave ``updatedAt`` as it was: attachments are their own
  rows. But the summary carries **``imageId``**, the primary photo's attachment id (absent
  when there is none), and it follows each of those changes. Deleting the primary photo
  leaves the item with no primary (Homebox doesn't promote the next one): ``imageId`` goes away.
  So the refresh compares ``imageId`` as well as ``updatedAt``; the index only holds the
  primary photo id, so non-primary uploads need no re-fetch.

**2. ``GET /entities`` lists items only** unless ``isLocation=true`` is passed: with no
``isLocation`` (and with ``includeArchived=true``) every entity has
``entityType.isLocation == false``, and ``isLocation=true`` lists exactly the locations. No
call returns both. Without ``pageSize`` the response is every match in one page
(``page: -1``, ``pageSize: -1``); with ``pageSize`` it pages (1-indexed ``page``). Summaries
carry no ``fields``, ``notes``, ``manufacturer``, ``modelNumber``, ``serialNumber`` or
``attachments``: the full fetch is needed once per item.

**3. Archived items:** listed only with ``includeArchived=true``, then with ``archived: true``
and the same ``updatedAt`` as their full record.

**4. Full-build cost** (``N_BULK`` extra items in the demo group):

- Homebox is not the bottleneck: on a local container one ``GET /entities/{id}`` takes ~1 ms,
  so ~300 items fetch in ~0.3 s one after another; all summaries come in one ~10 ms request.
- **The client's shared limiter gives ~10 requests/s, not 30.** ``per_sec(30, burst=10)``
  in throttled-py refills the bucket once per whole second and caps it at the burst, so it
  hands out at most 10 tokens a second. Measured: 9.6 to 10.2 req/s (create, fetch, delete
  alike). ``get_item`` doesn't go through the limiter today (only writes and
  ``get_attachment`` do); a build that sends its reads through it runs at 10 items/s.
- Extrapolated full build (one summary request plus one fetch per item):
  1,000 items take ~100 s at the limiter as configured, ~34 s at a real 30/s
  (``per_sec(30, burst=30)`` measures 30/s steady), ~1 s unthrottled on a local container.

Run with: uv run pytest -m live -s tests/test_search_index_probe_live.py
(``-s`` prints the measurements.)
"""

from __future__ import annotations

import asyncio
import io
import statistics
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from typing import Any

import pytest
import pytest_asyncio
from PIL import Image

from homebox_companion import HomeboxClient, ItemCreate
from homebox_companion.homebox.client import _get_homebox_rate_limiter
from homebox_companion.homebox.payloads import entity_update_payload

pytestmark = pytest.mark.live

# Items created for the full-build measurement (on top of the demo data).
N_BULK = 100


@dataclass
class _Probe:
    client: HomeboxClient
    token: str
    locations: list[dict[str, Any]]
    created: list[str]

    async def item(self, name: str) -> dict[str, Any]:
        """A fresh item in the first location, cleaned up after the test."""
        made = await self.client.create_item(self.token, ItemCreate(name=name, parentId=self.locations[0]["id"]))
        self.created.append(made["id"])
        return await self.get(made["id"])

    async def get(self, item_id: str) -> dict[str, Any]:
        return await self.client.get_item(self.token, item_id)

    async def put(self, item: dict[str, Any], **changes: Any) -> dict[str, Any]:
        """GET-merge-PUT, as the companion writes, then the fresh full record."""
        await asyncio.sleep(0.01)  # keep two writes from sharing a timestamp by chance
        payload = entity_update_payload(item)
        payload.update(changes)
        await self.client.update_item(self.token, item["id"], payload)
        return await self.get(item["id"])

    async def entities(self, **params: str) -> dict[str, Any]:
        """The raw ``GET /entities`` response."""
        response = await self.client.client.get(
            f"{self.client.base_url}/entities",
            headers={"Authorization": f"Bearer {self.token}"},
            params=params,
        )
        response.raise_for_status()
        return response.json()

    async def summary(self, item_id: str) -> dict[str, Any]:
        """The item's summary as the index's refresh sees it (archived included)."""
        listed = await self.entities(includeArchived="true")
        return next(entry for entry in listed["items"] if entry["id"] == item_id)

    async def photo(self, item_id: str, colour: str) -> dict[str, Any]:
        """Upload a photo and wait until Homebox has made its thumbnail.

        Deleting a photo before its thumbnail exists can wedge Homebox's database (seen by
        hand, see docs/homebox-api.md), so every photo here is left to finish first.
        """
        buffer = io.BytesIO()
        Image.new("RGB", (32, 32), colour).save(buffer, "JPEG")
        before = {a["id"] for a in (await self.get(item_id))["attachments"]}
        await self.client.upload_attachment(self.token, item_id, buffer.getvalue(), f"{colour}.jpg")
        for _ in range(100):
            item = await self.get(item_id)
            if len(item["attachments"]) > len(before) and all(a.get("thumbnail") for a in item["attachments"]):
                return item
            await asyncio.sleep(0.1)
        raise AssertionError("Homebox made no thumbnail within 10 s")


@pytest_asyncio.fixture
async def probe(homebox_api_url: str, homebox_credentials: tuple[str, str], cleanup_items: list[str]):
    async with HomeboxClient(base_url=homebox_api_url) as client:
        token = (await client.login(*homebox_credentials))["token"]
        yield _Probe(client, token, await client.list_locations(token), cleanup_items)


# ---------------------------------------------------------------------------
# 1. What moves updatedAt
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_updated_at_moves_on_custom_field_tag_move_and_archive(probe: _Probe) -> None:
    item = await probe.item("Index probe drill")
    tag_id = (await probe.client.list_tags(probe.token))[0]["id"]
    stamps = [item["updatedAt"]]

    # Each step's changes, worked out from the item as it stands before that step.
    steps: list[tuple[str, Callable[[dict[str, Any]], dict[str, Any]]]] = [
        ("custom field added", lambda _: {"fields": [{"type": "text", "name": "Colour", "textValue": "green"}]}),
        ("custom field changed", lambda it: {"fields": [{**it["fields"][0], "textValue": "blue"}]}),
        ("Tag added", lambda _: {"tagIds": [tag_id]}),
        ("Tag removed", lambda _: {"tagIds": []}),
        ("moved", lambda _: {"parentId": probe.locations[1]["id"]}),
        ("nothing changed", lambda _: {}),
        ("archived", lambda _: {"archived": True}),
    ]
    for label, changes in steps:
        item = await probe.put(item, **changes(item))
        print(f"\n{label}: {item['updatedAt']}")
        assert datetime.fromisoformat(item["updatedAt"]) > datetime.fromisoformat(stamps[-1]), f"later when {label}"
        assert (await probe.summary(item["id"]))["updatedAt"] == item["updatedAt"], "summary agrees with full record"
        stamps.append(item["updatedAt"])

    assert item["fields"][0]["textValue"] == "blue"
    assert item["parent"]["id"] == probe.locations[1]["id"]
    assert item["archived"] is True


@pytest.mark.asyncio
async def test_photo_changes_leave_updated_at_but_move_the_summary_image_id(probe: _Probe) -> None:
    item = await probe.item("Index probe lamp")
    stamp = item["updatedAt"]
    assert "imageId" not in await probe.summary(item["id"]), "no photo, no imageId"

    item = await probe.photo(item["id"], "red")
    first = item["attachments"][0]
    assert first["primary"] is True
    summary = await probe.summary(item["id"])
    assert summary["imageId"] == first["id"], "imageId is the primary photo's attachment id"
    assert (item["updatedAt"], summary["updatedAt"]) == (stamp, stamp), "a first photo leaves updatedAt"

    item = await probe.photo(item["id"], "blue")
    second = next(a for a in item["attachments"] if a["id"] != first["id"])
    assert second["primary"] is False
    assert (await probe.summary(item["id"]))["imageId"] == first["id"]
    assert item["updatedAt"] == stamp, "a second photo leaves updatedAt"

    await probe.client.update_attachment(probe.token, item["id"], second["id"], title=second["title"], primary=True)
    item = await probe.get(item["id"])
    assert (await probe.summary(item["id"]))["imageId"] == second["id"], "imageId follows the primary"
    assert item["updatedAt"] == stamp, "a new primary leaves updatedAt"

    await probe.client.delete_attachment(probe.token, item["id"], second["id"])
    item = await probe.get(item["id"])
    assert [(a["id"], a["primary"]) for a in item["attachments"]] == [(first["id"], False)], "no primary promoted"
    assert "imageId" not in await probe.summary(item["id"])
    assert item["updatedAt"] == stamp, "deleting the primary leaves updatedAt"


# ---------------------------------------------------------------------------
# 2. Entity listing
# ---------------------------------------------------------------------------


def _is_location(entry: dict[str, Any]) -> bool:
    return bool((entry.get("entityType") or {}).get("isLocation"))


@pytest.mark.asyncio
async def test_entities_list_items_only_unless_is_location_true(probe: _Probe) -> None:
    plain = await probe.entities()
    archived_too = await probe.entities(includeArchived="true")
    explicit = await probe.entities(isLocation="false")
    locations = await probe.entities(isLocation="true")

    for listing in (plain, archived_too, explicit):
        assert listing["items"], "the demo group has items"
        assert not any(_is_location(entry) for entry in listing["items"]), "no location among them"
    assert {e["id"] for e in plain["items"]} == {e["id"] for e in explicit["items"]}
    full_only = {"fields", "notes", "manufacturer", "modelNumber", "serialNumber", "attachments"}
    assert not any(full_only & entry.keys() for entry in archived_too["items"]), "summaries lack these"
    assert locations["items"] and all(_is_location(entry) for entry in locations["items"])
    assert {e["id"] for e in locations["items"]} == {loc["id"] for loc in probe.locations}

    # No pageSize: one page holding every match.
    assert (plain["page"], plain["pageSize"], len(plain["items"])) == (-1, -1, plain["total"])
    paged = await probe.entities(pageSize="2", page="1")
    assert (paged["page"], paged["pageSize"], len(paged["items"]), paged["total"]) == (1, 2, 2, plain["total"])


# ---------------------------------------------------------------------------
# 3. Archived items in summaries
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_archived_items_are_listed_with_updated_at_only_with_include_archived(probe: _Probe) -> None:
    item = await probe.put(await probe.item("Index probe old kettle"), archived=True)
    assert item["archived"] is True

    without = await probe.entities()
    assert item["id"] not in {entry["id"] for entry in without["items"]}

    summary = await probe.summary(item["id"])
    assert summary["archived"] is True
    assert summary["updatedAt"] == item["updatedAt"]


# ---------------------------------------------------------------------------
# 4. Full-build cost
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_full_build_cost(probe: _Probe) -> None:
    started = time.perf_counter()
    for n in range(N_BULK):
        made = await probe.client.create_item(
            probe.token,
            ItemCreate(name=f"Index probe bulk {n:03d}", parentId=probe.locations[n % len(probe.locations)]["id"]),
        )
        probe.created.append(made["id"])
    create_rate = N_BULK / (time.perf_counter() - started)

    # The summaries, all in one request.
    started = time.perf_counter()
    listed = await probe.entities(includeArchived="true")
    summaries_s = time.perf_counter() - started
    ids = [entry["id"] for entry in listed["items"]]
    assert len(ids) == listed["total"] >= N_BULK

    # Every item in full, one after another, no limiter.
    latencies: list[float] = []
    started = time.perf_counter()
    for item_id in ids:
        one = time.perf_counter()
        await probe.get(item_id)
        latencies.append(time.perf_counter() - one)
    unthrottled_s = time.perf_counter() - started

    # Every item in full through the client's shared limiter (as writes use it).
    limiter = _get_homebox_rate_limiter()

    async def fetch(item_id: str) -> None:
        await limiter.limit("homebox_write", cost=1)
        await probe.get(item_id)

    started = time.perf_counter()
    await asyncio.gather(*(fetch(item_id) for item_id in ids))
    throttled_s = time.perf_counter() - started
    throttled_rate = len(ids) / throttled_s

    print(
        f"\n{len(ids)} items: summaries {summaries_s * 1000:.0f} ms;"
        f" full fetch unthrottled {unthrottled_s:.2f} s (median {statistics.median(latencies) * 1000:.1f} ms);"
        f" through the limiter {throttled_s:.1f} s = {throttled_rate:.1f} req/s; creates ran at {create_rate:.1f}/s"
    )
    for inventory in (500, 1_000, 2_000, 5_000):
        print(
            f"  {inventory} items: ~{inventory / throttled_rate:.0f} s at the limiter as configured,"
            f" ~{inventory / 30:.0f} s at 30/s, ~{inventory * unthrottled_s / len(ids):.1f} s unthrottled"
        )

    # The limiter, not Homebox, sets the pace, and it gives ~10 req/s rather than 30.
    assert unthrottled_s * 5 < throttled_s
    assert 8 <= throttled_rate <= 13
    assert 8 <= create_rate <= 13
