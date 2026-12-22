"""Probe for onboarding's in-list duplicate rule (spec #46, ticket #176): a shelf photographed twice.

**Synthetic names.** There is no LLM key on the build machine, so the two readings are hand-written
lists of AI-style names (varied wording, word order, language mix, one typo), not real model output.
The shelf holds one drill, one multimeter, a stack of look-alike cables and so on; the second photo
overlaps the first on the left half, so TRUTH lists which reading-1 card each reading-2 card
really is (or None). Run: uv run pytest -m live -s tests/test_batch_duplicates_probe_live.py
(the live container only backs the second test, which asks the real index about reading 2.)
"""

from __future__ import annotations

import pytest

from homebox_companion import HomeboxClient, ItemCreate
from homebox_companion.search import SearchIndex
from homebox_companion.search.duplicates import IN_LIST_NAME_THRESHOLD, Draft, in_list_matches, likely_duplicates

pytestmark = pytest.mark.live

READING_1 = [
    "Bosch Cordless Drill",
    "USB-C Cable 1m",
    "USB-C Cable 2m",
    "HDMI Cable",
    "Lightning Cable",
    "Micro-USB Cable",
    "Digital Multimeter",
    "Soldering Iron",
    "AA Batteries",
    "AAA Batteries",
    "Extension Cord 5m",
    "Extension Cord 10m",
    "Screwdriver Set",
    "Needle Nose Pliers",
]
# (second photo's name, index into READING_1 it really is, or None)
READING_2: list[tuple[str, int | None]] = [
    ("Cordless Drill Bosch", 0),  # a drill named two ways (word order)
    ("USB-C Cable 1m", 1),
    ("USB-C Cable 2 m", 2),
    ("HDMI-Cable", 3),
    ("Lightning Charging Cable", 4),  # reworded: not caught by name, accepted
    ("Micro USB Cable", 5),
    ("Digital Multimeter", 6),
    ("Soldering Iron", 7),
    ("USB-A Cable", None),  # a new cable, on the right of the shelf
    ("Ethernet Cable 3m", None),
    ("Phone Charger", None),
    ("Hot Glue Gun", None),
    ("Screwdriver Set", 12),
    ("Pliers", None),
]
THRESHOLDS = (80, 85, 90, 95)


def _cards() -> list[tuple[str, Draft]]:
    first = [(f"a{i}", Draft(name=n)) for i, n in enumerate(READING_1)]
    second = [(f"b{i}", Draft(name=n)) for i, (n, _) in enumerate(READING_2)]
    return first + second


def _truth() -> set[tuple[str, str]]:
    return {(f"a{real}", f"b{i}") for i, (_, real) in enumerate(READING_2) if real is not None}


def test_in_list_threshold_on_a_shelf_photographed_twice() -> None:
    truth = _truth()
    print("\nthreshold  caught  missed  false-alarms  (of", len(truth), "real doubles)")
    results = {}
    for threshold in THRESHOLDS:
        found = in_list_matches(_cards(), threshold=threshold)
        pairs = {(earlier, later) for later, rows in found.items() for earlier, _ in rows}
        results[threshold] = pairs
        print(f"{threshold:>9}  {len(pairs & truth):>6}  {len(truth - pairs):>6}  {len(pairs - truth):>12}")
        for earlier, later in sorted(pairs - truth):
            print("   false alarm:", dict(_cards())[earlier].name, "~", dict(_cards())[later].name)
        for earlier, later in sorted(truth - pairs):
            print("   missed:", dict(_cards())[earlier].name, "~", dict(_cards())[later].name)
    # 90 (Quick-add's) flags cables that only differ in length; the in-list threshold is 95.
    assert len(results[90] - truth) > 1
    assert {("a0", "b0"), ("a1", "b1"), ("a3", "b3"), ("a6", "b6")} <= results[IN_LIST_NAME_THRESHOLD]
    assert results[IN_LIST_NAME_THRESHOLD] - truth <= {("a8", "a9")}


@pytest.mark.asyncio
async def test_reading_two_against_a_real_index_holding_reading_one(
    homebox_api_url: str, homebox_credentials: tuple[str, str], cleanup_items: list[str]
) -> None:
    async with HomeboxClient(base_url=homebox_api_url) as client:
        token = (await client.login(*homebox_credentials))["token"]
        location = (await client.list_locations(token))[0]["id"]
        for name in READING_1:
            made = await client.create_item(token, ItemCreate(name=name, parentId=location))
            cleanup_items.append(made["id"])
        index = SearchIndex("probe")
        await index.refresh(client, token)
    existing = {item.id: item.name for item in index.items.values()}
    for threshold in THRESHOLDS:
        hits = {
            name: [existing[c.item.id] for c in likely_duplicates(index, Draft(name=name), threshold=threshold)]
            for name, _ in READING_2
        }
        flagged = sum(1 for v in hits.values() if v)
        print(f"{threshold:>9}  existing-item candidates for {flagged} of {len(READING_2)} cards")
        if threshold == 90:
            for name, found in hits.items():
                print("   ", name, "->", found)
