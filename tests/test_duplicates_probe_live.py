"""Threshold probe for Quick-add's Likely duplicate check (spec #42, ticket #107), against
Homebox 0.26.1 with its demo inventory plus a handful of known duplicates and near-misses.

A draft's name is a **Similar name** of an item when the item is a hit of the Search call for
the draft's name (``query.search``: every draft word must match the item, typo-tolerantly) and
the two names score at least the threshold. Measured 2026-12-21:

**1. Token-set ratio can't do it.** It scores 100 whenever one name's words are a subset of the
other's, so the spec's own near-misses tie with real duplicates at any threshold:

=====================  =====================  =====  =====  ======  =====  ========  ==========
draft                  existing               same   set    sort    ratio  recalled  flagged@90
=====================  =====================  =====  =====  ======  =====  ========  ==========
Bosch drill            Bosch Drill            yes    100    100     100    yes       yes
bosch  drill           Bosch Drill            yes    100    100     95.7   yes       yes
Bosch Drll             Bosch Drill            yes    95.2   95.2    95.2   yes       yes
Akkuschrauber Bosch    Bosch Akkuschrauber    yes    100    100     68.4   yes       yes
Bosch Akkuschraubr     Bosch Akkuschrauber    yes    97.3   97.3    97.3   yes       yes
HDMI Kabel             HDMI-Kabel             yes    100    100     100    yes       yes
HDMI cable             HDMI-Kabel             yes    80.0   40.0    80.0   no        no
Bosch drill            Bosch drill bits       no     100    81.5    81.5   yes       no
USB-C Kabel            USB-C Kabel 2m         no     100    88.0    88.0   yes       no
USB-C Kabel 1m         USB-C Kabel 2m         no     92.9   92.9    92.9   no        no
USB-C Kabel 2m 3A      USB-C Kabel 2m         no     100    90.3    90.3   no        no
AAA batteries          AA batteries           no     96.0   96.0    96.0   no        no
Makita drill           Bosch Drill            no     62.5   43.5    52.2   no        no
=====================  =====================  =====  =====  ======  =====  ========  ==========

(scores on the folded names, rapidfuzz ``default_process``; *recalled*: the Search call for the
draft returns the item.) So the check uses **token-sort ratio**: word order, case, accents and
punctuation don't count, an extra word does.

**2. The Search gate does half the work.** A draft with a word the item lacks ("1m" vs "2m",
"AAA" vs "AA", "3A") is never a hit, so those near-misses never reach the ratio. A draft that is
a *shorter* name of an item ("Bosch drill" → "Bosch drill bits") is a hit and the ratio decides.

**3. False alarms over a whole inventory** (the 6 demo items plus ``EXISTING``, 46 items in
look-alike families, no real duplicates; every item's name as a draft against the rest):

- 80: 5 (Schraubendreher → Schraubendreher Set 88, USB-A Kabel → USB-C Kabel 1m / 2m 80,
  AA batteries → AAA batteries 96, Bosch Drill → Bosch drill bits 81)
- 85: 2 (Schraubendreher Set 88, AAA batteries 96)
- **90: 1** (AA batteries → AAA batteries 96: "aa" is under 4 letters, so Search matches it as a
  prefix of "aaa", and one letter apart scores 96)
- 95: 1 (the same)

**Default: 90** (the spec's suggestion). It catches every same-thing pair the fuzzy route can
(one-typo names score 95 to 97) and has one false alarm in 46 items, which costs a tap on
"It's a different item". 95 would behave the same on this inventory but drop two-typo names of
mid length. Not caught at any threshold: other-language names ("HDMI cable" / "HDMI-Kabel"),
which only Maybe you meant's meaning search could find.

Run with: uv run pytest -m live -s tests/test_duplicates_probe_live.py
(``-s`` prints the tables.)
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass
from typing import Any

import pytest
import pytest_asyncio
from rapidfuzz import fuzz, utils

from homebox_companion import HomeboxClient, ItemCreate
from homebox_companion.homebox.payloads import entity_update_payload
from homebox_companion.search import SearchIndex, SearchQuery, search
from homebox_companion.search.duplicates import DEFAULT_NAME_THRESHOLD, Draft, likely_duplicates, name_similarity
from homebox_companion.search.matching import fold

pytestmark = pytest.mark.live

# The existing items the probe adds to the demo inventory: the pairs' existing sides, then a
# household's worth of distinct things in families of look-alike names (none a duplicate of another).
EXISTING = [
    "Bosch Drill",
    "Bosch drill bits",
    "USB-C Kabel 2m",
    "Bosch Akkuschrauber",
    "HDMI-Kabel",
    "AA batteries",
    "USB-C Kabel 1m",
    "USB-C Ladegerät",
    "USB-A Kabel",
    "Micro-USB Kabel",
    "Lightning Kabel",
    "Verlängerungskabel 5m",
    "Verlängerungskabel 10m",
    "AAA batteries",
    "9V Batterie",
    "Schraubendreher",
    "Schraubendreher Set",
    "Kreuzschlitz Schraubendreher PH1",
    "Kreuzschlitz Schraubendreher PH2",
    "Bosch Stichsäge",
    "Makita Stichsäge",
    "Hammer",
    "Gummihammer",
    "Wasserwaage 60cm",
    "Wasserwaage 120cm",
    "Zange",
    "Kombizange",
    "Spitzzange",
    "LED Lampe E27",
    "LED Lampe E14",
    "Tischlampe",
    "Stehlampe",
    "Winterjacke",
    "Winterjacke Kinder",
    "Schlafsack",
    "Schlafsack Kinder",
    "Raspberry Pi 4",
    "Raspberry Pi 5",
    "iPhone 12",
    "iPhone 13",
]

# (draft name, existing name, is it the same thing?)
PAIRS: list[tuple[str, str, bool]] = [
    ("Bosch drill", "Bosch Drill", True),
    ("bosch  drill", "Bosch Drill", True),
    ("Bosch Drll", "Bosch Drill", True),
    ("Akkuschrauber Bosch", "Bosch Akkuschrauber", True),
    ("Bosch Akkuschraubr", "Bosch Akkuschrauber", True),
    ("Bosch drill", "Bosch drill bits", False),
    ("USB-C Kabel", "USB-C Kabel 2m", False),
    ("USB-C Kabel 1m", "USB-C Kabel 2m", False),
    ("USB-C Kabel 2m 3A", "USB-C Kabel 2m", False),
    ("HDMI Kabel", "HDMI-Kabel", True),
    ("HDMI cable", "HDMI-Kabel", True),
    ("AAA batteries", "AA batteries", False),
    ("Makita drill", "Bosch Drill", False),
]

THRESHOLDS = (80, 85, 90, 95)


def _key(name: str) -> str:
    return utils.default_process(fold(name))


@dataclass
class _Probe:
    client: HomeboxClient
    token: str
    location_id: str
    created: list[str]

    async def item(self, name: str, **changes: Any) -> dict[str, Any]:
        made = await self.client.create_item(self.token, ItemCreate(name=name, parentId=self.location_id))
        self.created.append(made["id"])
        if changes:
            item = await self.client.get_item(self.token, made["id"])
            await self.client.update_item(self.token, made["id"], {**entity_update_payload(item), **changes})
        return await self.client.get_item(self.token, made["id"])


@pytest_asyncio.fixture
async def probe(homebox_api_url: str, homebox_credentials: tuple[str, str], cleanup_items: list[str]):
    async with HomeboxClient(base_url=homebox_api_url) as client:
        token = (await client.login(*homebox_credentials))["token"]
        locations = await client.list_locations(token)
        yield _Probe(client, token, locations[0]["id"], cleanup_items)


async def _index(probe: _Probe) -> SearchIndex:
    index = SearchIndex("probe")
    await index.refresh(probe.client, probe.token)
    return index


@pytest.mark.asyncio
async def test_similar_name_scores_for_known_duplicates_and_near_misses(probe: _Probe) -> None:
    for name in EXISTING:
        await probe.item(name)
    index = await _index(probe)
    ids = {item.name: item.id for item in index.items.values() if item.id in probe.created}

    print(f"\n{'draft':22} {'existing':22} same  set  sort ratio  recalled  candidate@{DEFAULT_NAME_THRESHOLD:g}")
    wrong: list[str] = []
    for draft, existing, same in PAIRS:
        a, b = _key(draft), _key(existing)
        hits = {hit.item.id for hit in search(index, SearchQuery(q=draft, limit=200)).hits}
        recalled = ids[existing] in hits
        flagged = ids[existing] in {c.item.id for c in likely_duplicates(index, Draft(name=draft))}
        print(
            f"{draft:22} {existing:22} {'yes' if same else 'no ':4} {fuzz.token_set_ratio(a, b):5.1f}"
            f" {fuzz.token_sort_ratio(a, b):5.1f} {fuzz.ratio(a, b):5.1f}  {'yes' if recalled else 'no ':8}"
            f"  {'yes' if flagged else 'no'}"
        )
        if flagged != same:
            wrong.append(f"{draft} / {existing}")
    print(f"misjudged at {DEFAULT_NAME_THRESHOLD:g}: {wrong}")

    assert wrong == ["HDMI cable / HDMI-Kabel"], "only the cross-language pair is missed"


@pytest.mark.asyncio
async def test_the_inventory_against_itself(probe: _Probe) -> None:
    """Every item's name as a draft (demo items and ``EXISTING``): any other item it finds is a
    false alarm (the inventory has no duplicates), counted per threshold."""
    for name in EXISTING:
        await probe.item(name)
    index = await _index(probe)
    items = list(index.items.values())
    print(f"\n{len(items)} items")

    for threshold in THRESHOLDS:
        alarms: list[str] = []
        for item in items:
            for candidate in likely_duplicates(index, Draft(name=item.name), threshold=threshold):
                if candidate.item.id != item.id:
                    alarms.append(f"{item.name} → {candidate.item.name} ({candidate.similarity:.0f})")
        print(f"threshold {threshold}: {len(alarms)} false alarms {alarms}")
        if threshold == DEFAULT_NAME_THRESHOLD:
            assert alarms == ["AA batteries → AAA batteries (96)"]

    for item in items:
        found = likely_duplicates(index, Draft(name=item.name))
        assert item.id in {c.item.id for c in found}, f"{item.name} finds itself"


@pytest.mark.asyncio
async def test_barcode_and_serial_through_real_items(probe: _Probe) -> None:
    gone = await probe.item(
        "Probe kettle",
        archived=True,
        fields=[{"type": "text", "name": "Barcode", "textValue": "4006381333931"}],
    )
    lent = await probe.item(
        "Probe saw",
        serialNumber="XK-22 9981",
        fields=[{"type": "text", "name": "Lent to", "textValue": "Jonas"}],
    )
    await asyncio.sleep(0)
    index = await _index(probe)

    found = likely_duplicates(index, Draft(name="Wasserkocher", serial="xk229981", barcode="4006381333931"))

    assert [(c.item.id, c.reasons) for c in found] == [(gone["id"], ("barcode",)), (lent["id"], ("serial",))]
    assert found[0].item.gone
    assert found[1].item.field("Lent to") == "Jonas"
    assert name_similarity("Bosch drill", "Bosch Drill") == 100
