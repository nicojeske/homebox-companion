"""Live probes for product barcodes (spec #39, ticket #71).

**Homebox's custom-field filter** (against Homebox 0.26.1, the tests below):

- ``GET /entities?fields=Barcode=<code>`` matches the value exactly: a shorter code, a
  longer code and the code with a leading space are all left out. The field name is
  case-sensitive too (``barcode=`` finds nothing).
- Archived items are left out unless ``includeArchived=true``, as for every ``/entities``
  list; with it they come back with ``archived: true``.
- The list summaries carry ``id``, ``name``, ``assetId``, ``archived``, ``parent`` and,
  with a photo, ``imageId``, but not the custom fields; the location path needs
  ``/entities/{id}/path``.
- A PUT with the ``fields`` list from GET, the ``Barcode`` entry merged in
  (``merge_barcode_field``), keeps every other field's id and value.

**UPCitemdb's trial endpoint** (``GET https://api.upcitemdb.com/prod/trial/lookup?upc=``,
observed 2026-12-21; two requests per run, the trial allows 100 a day):

- Every reply carries ``X-RateLimit-Limit: 100``, ``X-RateLimit-Remaining`` and
  ``X-RateLimit-Reset`` (epoch seconds).
- Hit: 200, ``{"code": "OK", "total": 1, "offset": 0, "items": [{"ean", "title",
  "brand", "model", "category", "images": [...], "offers": [...], ...}]}``. Missing
  values are empty strings or empty lists. Hits can be junk (2000000000008, an in-store
  number, came back as an industrial PLC module), so a hit is only ever a suggestion.
- Miss: 200, ``{"code": "OK", "total": 0, "offset": 0, "items": []}``.
- A bad check digit: 400 ``{"code": "INVALID_UPC", "message": "Not a valid UPC code."}``
  (the companion never sends one: codes are normalised and checked first).
- Limit reached: not triggered (it would spend the day's quota). UPCitemdb's error table
  (https://www.upcitemdb.com/wp/docs/main/development/errors/) gives 429 with
  ``"code": "EXCEED_LIMIT"``; 429 ``TOO_FAST`` is the burst limit. The recorded
  replies in tests/test_barcode_lookup.py use these.

Run with: uv run pytest -m live tests/test_barcode_live.py
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from typing import Any

import httpx
import pytest
import pytest_asyncio

from homebox_companion import HomeboxClient, ItemCreate
from server.api.barcodes import items_with_barcode
from server.api.item_barcode import PutBarcodeRequest, RestoreBarcodeRequest, put_item_barcode, restore_item_barcode
from server.services.barcode_lookup import UPCITEMDB_TRIAL_URL
from server.services.product_barcodes import merge_barcode_field

pytestmark = pytest.mark.live

CODE = "4006381333931"  # Stabilo Point 88, EAN-13
UNKNOWN = "4260998877664"  # valid check digit, sold by nobody


@dataclass
class _Probe:
    client: HomeboxClient
    token: str
    ids: dict[str, str]


async def _put_fields(client: HomeboxClient, token: str, item_id: str, fields: list[dict[str, Any]], **extra: Any):
    """Write an item's fields (Homebox's PUT is a full replace, so echo the rest back)."""
    current = await client.get_item(token, item_id)
    payload = {
        "id": item_id,
        "name": current["name"],
        "quantity": current.get("quantity", 1),
        "parentId": (current.get("parent") or {}).get("id"),
        "archived": current.get("archived", False),
        "fields": fields,
        **extra,
    }
    return await client.update_item(token, item_id, payload)


@pytest_asyncio.fixture
async def probe(homebox_api_url: str, homebox_credentials: tuple[str, str], cleanup_items: list[str]):
    """Items whose Barcode is the code (one archived), or a near miss of it."""
    async with HomeboxClient(base_url=homebox_api_url) as client:
        token = (await client.login(*homebox_credentials))["token"]
        parent_id = (await client.list_locations(token))[0]["id"]
        ids: dict[str, str] = {}
        for name, value, archived in [
            ("exact", CODE, False),
            ("archived", CODE, True),
            ("shorter", CODE[:-1], False),
            ("longer", CODE + "0", False),
            ("spaced", f" {CODE}", False),
        ]:
            item = await client.create_item(token, ItemCreate(name=f"Barcode probe {name}", parentId=parent_id))
            cleanup_items.append(item["id"])
            ids[name] = item["id"]
            other = {"name": "Colour", "type": "text", "textValue": "Azure"}
            await _put_fields(
                client,
                token,
                item["id"],
                [{"name": "Barcode", "type": "text", "textValue": value}, other],
                archived=archived,
            )
        yield _Probe(client, token, ids)


def _names(response: dict[str, Any]) -> list[str]:
    return sorted(item["name"] for item in response["items"])


@pytest.mark.asyncio
async def test_barcode_filter_matches_exactly_with_archived_items_on_request(probe: _Probe) -> None:
    client, token = probe.client, probe.token

    default = await client.list_items(token, custom_fields={"Barcode": CODE})
    with_archived = await client.list_items(token, custom_fields={"Barcode": CODE}, include_archived=True)
    lower_case_name = await client.list_items(token, custom_fields={"barcode": CODE}, include_archived=True)

    assert _names(default) == ["Barcode probe exact"]
    assert _names(with_archived) == ["Barcode probe archived", "Barcode probe exact"]
    assert {item["name"]: item["archived"] for item in with_archived["items"]} == {
        "Barcode probe archived": True,
        "Barcode probe exact": False,
    }
    assert lower_case_name["items"] == []
    # Summaries leave the custom fields out: a list row needs nothing more than these.
    assert {"id", "name", "assetId", "archived", "parent"} <= set(with_archived["items"][0])
    assert "fields" not in with_archived["items"][0]


@pytest.mark.asyncio
async def test_match_route_returns_every_item_carrying_the_barcode_archived_included(probe: _Probe) -> None:
    response = await items_with_barcode(CODE, probe.token, probe.client, date.today())

    assert sorted((item.name, item.archived) for item in response.items) == [
        ("Barcode probe archived", True),
        ("Barcode probe exact", False),
    ]
    assert all(item.path for item in response.items)


@pytest.mark.asyncio
async def test_merged_barcode_write_keeps_every_other_field_id_and_value(probe: _Probe) -> None:
    client, token = probe.client, probe.token
    item_id = probe.ids["shorter"]
    before = await client.get_item(token, item_id)
    ids_before = {field["name"]: field["id"] for field in before["fields"]}

    await _put_fields(client, token, item_id, merge_barcode_field(before["fields"], CODE))
    after = await client.get_item(token, item_id)

    assert {field["name"]: field["id"] for field in after["fields"]} == ids_before
    assert {field["name"]: field["textValue"] for field in after["fields"]} == {"Barcode": CODE, "Colour": "Azure"}
    matched = await client.list_items(token, custom_fields={"Barcode": CODE})
    assert "Barcode probe shorter" in _names(matched)


@pytest.mark.asyncio
async def test_put_and_undo_through_the_routes_keep_field_ids_and_make_the_item_findable(probe: _Probe) -> None:
    client, token = probe.client, probe.token
    item_id = probe.ids["shorter"]  # carries Barcode=<shorter> and Colour=Azure
    before = await client.get_item(token, item_id)
    ids_before = {field["name"]: field["id"] for field in before["fields"]}
    new_code = "4260998877664"

    write = await put_item_barcode(item_id, PutBarcodeRequest(code=new_code, replace=True), token, client)
    after = await client.get_item(token, item_id)
    assert write.previousCode == CODE[:-1]
    assert {field["name"]: field["id"] for field in after["fields"]} == ids_before
    found = await items_with_barcode(new_code, token, client, date.today())
    assert [match.id for match in found.items] == [item_id]

    request = RestoreBarcodeRequest.model_validate({"code": new_code, "previousCode": write.previousCode})
    await restore_item_barcode(item_id, request, token, client)
    restored = await client.get_item(token, item_id)
    assert {field["name"]: field["textValue"] for field in restored["fields"]} == {
        "Barcode": CODE[:-1],
        "Colour": "Azure",
    }
    assert {field["name"]: field["id"] for field in restored["fields"]} == ids_before


@pytest.mark.asyncio
async def test_upcitemdb_hit_and_miss_replies() -> None:
    async with httpx.AsyncClient(timeout=15) as http:
        hit = await http.get(UPCITEMDB_TRIAL_URL, params={"upc": CODE})
        if hit.status_code == 429:
            pytest.skip(f"UPCitemdb limit reached: {hit.text}")
        miss = await http.get(UPCITEMDB_TRIAL_URL, params={"upc": UNKNOWN})

    assert hit.status_code == 200
    assert hit.headers["X-RateLimit-Limit"] == "100"
    assert "X-RateLimit-Remaining" in hit.headers
    assert "X-RateLimit-Reset" in hit.headers
    body = hit.json()
    assert body["code"] == "OK"
    assert body["total"] == 1
    item = body["items"][0]
    assert item["ean"] == CODE
    assert item["brand"] == "STABILO"
    assert "Stabilo" in item["title"]
    assert isinstance(item["images"], list)
    assert "category" in item

    assert miss.status_code == 200
    assert miss.json() == {"code": "OK", "total": 0, "offset": 0, "items": []}
