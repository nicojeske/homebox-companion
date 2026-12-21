"""Probe before building bulk actions (spec #44, ticket #132), against Homebox 0.26.1.

40 items (half with custom fields of their own: text, number, boolean; some lent, some gone,
Sold or Given away with a Notes line) get 40 item state changes, **four at a time** in list
order, the bulk runner's shape: Move (on items at home, lent and gone), Lend (at home, lent to
someone else, gone), Returned, Gone (at home, lent) and Not gone after all, interleaved so the
four in flight are always a mix. They go through the ``/items/{id}/state/*`` routes, with the
real Borrower list and the search index's write-through wired as ``server/app.py`` does. Then
the batch's Undo runs the same way.

**Finding: four at a time is safe; the bulk runner uses 4.** No server fix was needed.

- Every change and every Undo answers 200: no Homebox error (no ``SQLITE_BUSY``), no rate
  limiter rejection. Every item's own custom fields keep their ids and values, and name, asset
  ID, serial, manufacturer and the rest are untouched; afterwards each item reads back exactly
  what the change should write, and after the Undo exactly what it started with.
- **The companion's write limiter sets the pace, not the concurrency.** Each change is one
  limited PUT (the GETs are not limited), so a batch runs at the limiter's ~10 writes/s
  (docs/homebox-api.md, Request rate): 40 changes, or their Undo, in ~3.3 to ~4.3 s.
  Measured with the same 40: one at a time ~3.4 s, four ~3.3 to ~4.1 s, eight ~4.2 s. More in
  flight only makes each call wait longer in the limiter (eight: median 1 s per call, max 3 s);
  fewer is no slower. The limiter isn't first come, first served: at four the median call
  takes ~20 ms but one waited up to ~4 s, far below the limiter's 30 s timeout.
- Homebox has headroom: with the limiter taken out, 40 changes ran with 4, 16 and even 40 in
  flight, all 200, at ~40 to ~110 changes/s. So a faster bulk run is a limiter change
  (``per_sec(30, burst=30)`` gives a real 30/s), not a Homebox risk.
- Side finding, not a bulk problem: ``get_borrowers`` makes a new ``Borrowers`` per request,
  so its lock guards nothing across requests and ``resolve`` caches the list before the PUT.
  Two Lends to *different* new names in flight at once keep only the last-saved one in the
  Borrower list (the items themselves are lent correctly). A bulk Lend has one borrower, so
  it is not affected.

Run with: uv run pytest -m live -s tests/test_bulk_state_probe_live.py
(``-s`` prints the timings.)
"""

from __future__ import annotations

import asyncio
import json
import statistics
import time
from collections import deque
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from typing import Any

import httpx
import pytest

from homebox_companion import HomeboxClient, ItemCreate
from homebox_companion.homebox.payloads import entity_update_payload
from homebox_companion.search.indexes import SearchIndexes
from server.services.companion_fields import STATE_FIELDS
from server.services.item_state import Gone, Lend, change_item_state

pytestmark = pytest.mark.live

TODAY = date(2026, 12, 21)
CONCURRENCY = 4
"""What the bulk runner uses (spec #44, Progress and results)."""
N_ITEMS = 40
ACTIONS = ("move", "lend", "returned", "gone", "not-gone")
"""Item ``i`` gets ``ACTIONS[i % 5]``, so the four in flight are always a mix."""
OWN_FIELDS = [
    {"type": "text", "name": "Barcode", "textValue": "4006381333931"},
    {"type": "number", "name": "Warranty years", "numberValue": 3},
    {"type": "boolean", "name": "Fragile", "booleanValue": True},
    {"type": "text", "name": "Colour", "textValue": "green"},
]
KEPT = ("name", "description", "quantity", "assetId", "manufacturer", "modelNumber", "serialNumber", "insured")
SOLD = ("archived", "soldDate", "soldTo", "soldPrice", "soldNotes")


@dataclass
class Case:
    """One item of the batch: its action, how it starts and what it reads back at each step."""

    index: int
    action: str
    start: str
    """``home``, ``lent`` (to Anna) or ``gone`` (Sold to Max, or Given away to Lisa with a Notes line)."""
    own_fields: bool
    item_id: str = ""
    others: dict[str, dict[str, Any]] = field(default_factory=dict)
    """The item's own custom fields by id, as they read back before the run."""
    before: dict[str, Any] = field(default_factory=dict)
    undo: dict[str, Any] = field(default_factory=dict)


def _cases() -> list[Case]:
    cases = []
    for i in range(N_ITEMS):
        action, j = ACTIONS[i % 5], i // 5
        start = {
            "move": ("home", "lent", "gone")[j % 3],
            "lend": ("home", "lent", "gone")[j % 3],
            "returned": "lent",
            "gone": ("home", "lent")[j % 2],
            "not-gone": "gone",
        }[action]
        cases.append(Case(i, action, start, own_fields=j % 2 == 0))
    return cases


def _request(case: Case, destination_id: str) -> tuple[str, dict[str, Any] | None]:
    path = f"/items/{case.item_id}/state/{case.action}"
    body = {
        "move": {"locationId": destination_id},
        "lend": {"borrower": "Ben"},
        "returned": None,
        "gone": {"reason": "Given away", "recipient": "Lisa", "note": "bulk"},
        "not-gone": None,
    }[case.action]
    return path, body


def _state_texts(item: dict[str, Any]) -> dict[str, str]:
    return {f["name"]: f["textValue"] for f in item["fields"] if f["name"] in STATE_FIELDS}


def _others(item: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {f["id"]: f for f in item["fields"] if f["name"] not in STATE_FIELDS}


def _app_client(client: HomeboxClient, token: str, data: Path) -> httpx.AsyncClient:
    """The item state routes as the frontend calls them, with the real Borrower list and the
    search index's write-through (both as ``server/app.py`` wires them, kept in ``data``)."""
    from fastapi import FastAPI

    from server.api import item_state as module
    from server.dependencies import get_borrowers, get_client, get_local_date, get_token
    from server.services.borrowers import BORROWERS_FILE, Borrowers

    indexes = SearchIndexes(data / "search")

    async def write_through(token: str, write: Any) -> None:
        await indexes.write_through(client, token, write)

    client.write_listener = write_through
    app = FastAPI()
    app.include_router(module.router)
    app.dependency_overrides[get_client] = lambda: client
    app.dependency_overrides[get_token] = lambda: token
    app.dependency_overrides[get_local_date] = lambda: TODAY
    app.dependency_overrides[get_borrowers] = lambda: Borrowers(data / BORROWERS_FILE)
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test", timeout=60)


@dataclass
class Run:
    """What one batch did: per call (case index, status, seconds), and the most in flight at once."""

    calls: list[tuple[int, int, float, str]] = field(default_factory=list)
    most_in_flight: int = 0
    seconds: float = 0.0


async def _run_batch(app: httpx.AsyncClient, jobs: list[tuple[Case, str, dict[str, Any] | None]]) -> Run:
    """The bulk runner's shape: ``CONCURRENCY`` workers take the next item in list order."""
    queue = deque(jobs)
    run = Run()
    in_flight = 0

    async def worker() -> None:
        nonlocal in_flight
        while queue:
            case, path, body = queue.popleft()
            in_flight += 1
            run.most_in_flight = max(run.most_in_flight, in_flight)
            began = time.perf_counter()
            try:
                response = await app.post(path, json=body)
            finally:
                in_flight -= 1
            run.calls.append((case.index, response.status_code, time.perf_counter() - began, response.text))

    began = time.perf_counter()
    await asyncio.gather(*(worker() for _ in range(CONCURRENCY)))
    run.seconds = time.perf_counter() - began
    return run


def _report(label: str, run: Run) -> None:
    latencies = [seconds for _, _, seconds, _ in run.calls]
    print(
        f"\n{label}: {len(run.calls)} changes in {run.seconds:.2f} s ({len(run.calls) / run.seconds:.1f}/s), "
        f"most in flight {run.most_in_flight}, per call median {statistics.median(latencies):.3f} s, "
        f"max {max(latencies):.3f} s"
    )


async def _set_up(client: HomeboxClient, token: str, case: Case, shelf_id: str, cleanup: list[str]) -> None:
    made = await client.create_item(token, ItemCreate(name=f"Bulk probe {case.index:02d}", parentId=shelf_id))
    case.item_id = made["id"]
    cleanup.append(case.item_id)
    payload = entity_update_payload(await client.get_item(token, case.item_id))
    payload.update(notes="Bought at the hardware store", manufacturer="Acme", serialNumber=f"SN-{case.index}")
    if case.own_fields:
        payload["fields"] = OWN_FIELDS
    await client.update_item(token, case.item_id, payload)
    if case.start == "lent":
        await change_item_state(client, token, case.item_id, Lend("Anna"), today=TODAY)
    elif case.start == "gone" and case.index % 2:
        await change_item_state(client, token, case.item_id, Gone("Sold", buyer="Max", price=40.5), today=TODAY)
    elif case.start == "gone":
        await change_item_state(client, token, case.item_id, Gone("Given away", recipient="Lisa"), today=TODAY)
    item = await client.get_item(token, case.item_id)
    case.others = _others(item)
    assert len(case.others) == (len(OWN_FIELDS) if case.own_fields else 0)
    case.before = item


def _assert_kept(case: Case, item: dict[str, Any]) -> None:
    assert _others(item) == case.others, f"item {case.index}: its own custom fields keep their ids and values"
    assert {k: item[k] for k in KEPT} == {k: case.before[k] for k in KEPT}, f"item {case.index}"


def _assert_after(case: Case, item: dict[str, Any], shelf_id: str, destination_id: str) -> None:
    _assert_kept(case, item)
    state = _state_texts(item)
    match case.action:
        case "move":
            assert item["parent"]["id"] == destination_id
            assert (item["archived"], state) == (False, {}), f"item {case.index}: the destination wins"
        case "lend":
            assert item["parent"]["id"] == shelf_id
            assert item["archived"] is False
            assert state == {"Lent to": "Ben", "Lent since": TODAY.isoformat()}, f"item {case.index}"
        case "returned":
            assert (item["archived"], state) == (False, {}), f"item {case.index}"
        case "gone":
            assert item["archived"] is True
            assert state == {"Gone reason": "Given away", "Gone date": TODAY.isoformat()}, f"item {case.index}"
            assert item["notes"] == "Bought at the hardware store\nGone: given away to Lisa · bulk"
        case "not-gone":
            assert (item["archived"], state) == (False, {}), f"item {case.index}"
            assert (item["soldTo"], item["soldPrice"]) == ("", 0)
            assert item["notes"] == "Bought at the hardware store"


def _assert_undone(case: Case, item: dict[str, Any]) -> None:
    _assert_kept(case, item)
    assert item["parent"]["id"] == case.before["parent"]["id"], f"item {case.index}"
    assert _state_texts(item) == _state_texts(case.before), f"item {case.index}"
    assert {k: item[k] for k in (*SOLD, "notes")} == {k: case.before[k] for k in (*SOLD, "notes")}, f"item {case.index}"


@pytest.mark.asyncio
async def test_forty_state_changes_four_at_a_time(
    homebox_api_url: str,
    homebox_credentials: tuple[str, str],
    cleanup_locations: list[str],
    cleanup_items: list[str],
    tmp_path: Path,
) -> None:
    async with HomeboxClient(base_url=homebox_api_url) as client:
        token = (await client.login(*homebox_credentials))["token"]
        shelf = await client.create_location(token, "Bulk probe shelf")
        garage = await client.create_location(token, "Bulk probe garage")
        cleanup_locations.extend([shelf["id"], garage["id"]])

        cases = _cases()
        for case in cases:
            await _set_up(client, token, case, shelf["id"], cleanup_items)
        by_index = {case.index: case for case in cases}

        async with _app_client(client, token, tmp_path) as app:
            changes = await _run_batch(app, [(c, *_request(c, garage["id"])) for c in cases])
            _report("Changes", changes)
            failed = [(i, status, text) for i, status, _, text in changes.calls if status != 200]
            assert not failed, failed
            assert changes.most_in_flight == CONCURRENCY

            for case in cases:
                _assert_after(case, await client.get_item(token, case.item_id), shelf["id"], garage["id"])
            for index, _, _, text in changes.calls:
                by_index[index].undo = json.loads(text)["undo"]

            # One Undo reverts the whole batch, the same way: four at a time.
            undos = await _run_batch(app, [(c, f"/items/{c.item_id}/state/undo", c.undo) for c in cases])
            _report("Undo", undos)
            failed = [(i, status, text) for i, status, _, text in undos.calls if status != 200]
            assert not failed, failed

        for case in cases:
            _assert_undone(case, await client.get_item(token, case.item_id))
