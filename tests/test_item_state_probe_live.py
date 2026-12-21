"""Probes before building the item states (spec #40, ticket #83), against Homebox 0.26.1.

**1. Field round-trip** (GET, then ``entity_update_payload`` + ``merge_custom_fields``, PUT):

- Adding ``Lent to`` / ``Lent since`` / ``Due back`` as new text entries (no ``id``) appends
  them; Homebox gives each an id. Every other custom field keeps its id, type and value:
  a text ``Barcode``, a ``number`` field (``numberValue``) and a ``boolean`` field
  (``booleanValue``) alike, as do notes, serial and manufacturer.
- Changing a value through ``merge_custom_fields`` keeps that field's id (it is updated in
  place, not recreated).
- Dropping the entry from ``fields`` deletes the field. Sending it with ``textValue: ""``
  does **not** clear it: the field stays, empty, with its id. So "clear" = leave it out
  (``merge_custom_fields`` does that for ``None`` and ``""``).
- Every field reads back with all of ``id``, ``type``, ``name``, ``textValue``,
  ``numberValue``, ``booleanValue`` (the unused ones as ``""`` / ``0`` / ``false``).
- ``archived`` plus ``soldDate`` / ``soldTo`` / ``soldPrice`` / ``soldNotes`` round-trip in
  one PUT (``soldDate`` as ``YYYY-MM-DD``, ``soldPrice`` as a float: 40.5 reads back 40.5),
  and a later echo of the GET (``entity_update_payload``) keeps them all.
- A PUT that leaves ``archived`` and the sold fields out resets them to ``false`` / ``""`` /
  ``""`` / ``0`` / ``""``; custom fields and notes are untouched by that.
- Unset ``soldDate`` reads back as ``""``. ``None``, ``""`` and ``"0001-01-01"`` all clear it.

**2. Borrower seed** (``GET /entities/fields/values?field=Lent to``):

- A flat JSON list of strings, the distinct values of that field over the group's items.
  Only exact duplicates collapse: ``"Jonas"``, ``"jonas"`` and ``" Jonas "`` come back as
  three values (no trimming, no case folding), and an empty value is included as ``""``.
- **Archived items are included** (there is no ``includeArchived`` switch on this endpoint).
  A deleted item's value disappears with it.
- No ordering by recency (values came back in creation order); no counts or dates.
- The field name is matched case-sensitively: ``field=lent to`` returns ``[]``.

**3. Photos for AI** (5 photos on one item, fetched with ``get_attachment`` and encoded with
``encode_image_bytes_to_data_uri`` as ``POST /tools/vision/analyze`` does):

- ``attachments`` lists the photos in upload order, each with ``id``, ``type`` (``photo``),
  ``primary``, ``title``, ``mimeType``, ``path`` and (once Homebox has made it) ``thumbnail``;
  the thumbnail is nested, not a separate attachment. The first photo uploaded became primary.
- Homebox stores the uploaded bytes as they are: three 4032x3024 camera JPEGs stay ~3.5 MB.
- Encoding caps the long side at 2048 px (JPEG q85, EXIF orientation applied): the 12 MP
  photos go out at 1536x2048, 0.69-0.73 MB; a companion-uploaded photo (1920 px, q75,
  465 KB) is re-encoded *larger* (522 KB); a 1600x1200 JPEG goes out at 265 KB. Five photos
  make 3.86 M characters of data URIs (~2.9 MB of JPEG).
- Fetching all five in parallel from a local container: ~0.02 s. Encoding is synchronous
  CPU work: ~0.15 s per 12 MP photo, ~0.02 s per small one (0.5 s for the five), so a server
  route should run it off the event loop. ``get_attachment`` goes through the client's shared
  write rate limiter (30/s, burst 10): right after bulk writes the fetch waited ~1 s.
- Time to a model result: unmeasured unless an LLM key is configured
  (``test_analyzer_latency_on_item_photos`` skips without one).

Run with: uv run pytest -m live -s tests/test_item_state_probe_live.py
(``-s`` prints the measurements; the analyzer timing also needs ``HBC_LLM_API_KEY``.)
"""

from __future__ import annotations

import asyncio
import base64
import io
import time
import uuid
from dataclasses import dataclass
from typing import Any

import pytest
import pytest_asyncio
from PIL import Image

from homebox_companion import HomeboxClient, ItemCreate
from homebox_companion.ai.images import compress_image_for_upload, encode_image_bytes_to_data_uri
from homebox_companion.homebox.payloads import entity_update_payload
from server.services.item_fields import merge_custom_fields
from tests.conftest import ASSETS_DIR

pytestmark = pytest.mark.live

SOLD = ("archived", "soldDate", "soldTo", "soldPrice", "soldNotes")
STATE_LENT = ("Lent to", "Lent since", "Due back")


@dataclass
class _Probe:
    client: HomeboxClient
    token: str
    location_id: str
    created: list[str]

    async def item(self, name: str, **extra: Any) -> dict[str, Any]:
        """A fresh item, cleaned up after the test, with ``extra`` written by one PUT."""
        made = await self.client.create_item(self.token, ItemCreate(name=name, parentId=self.location_id))
        self.created.append(made["id"])
        if extra:
            await self.put(await self.get(made["id"]), **extra)
        return await self.get(made["id"])

    async def get(self, item_id: str) -> dict[str, Any]:
        return await self.client.get_item(self.token, item_id)

    async def put(self, item: dict[str, Any], **changes: Any) -> dict[str, Any]:
        """GET-merge-PUT the way the companion does it: echo everything, then apply changes."""
        payload = entity_update_payload(item)
        payload.update(changes)
        await self.client.update_item(self.token, item["id"], payload)
        return await self.get(item["id"])

    async def put_fields(self, item: dict[str, Any], fields: dict[str, str | None], **changes: Any) -> dict[str, Any]:
        return await self.put(item, fields=merge_custom_fields(item.get("fields"), fields), **changes)


@pytest_asyncio.fixture
async def probe(homebox_api_url: str, homebox_credentials: tuple[str, str], cleanup_items: list[str]):
    async with HomeboxClient(base_url=homebox_api_url) as client:
        token = (await client.login(*homebox_credentials))["token"]
        location_id = (await client.list_locations(token))[0]["id"]
        yield _Probe(client, token, location_id, cleanup_items)


def _by_name(item: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {field["name"]: field for field in item.get("fields") or []}


def _sold(item: dict[str, Any]) -> dict[str, Any]:
    return {key: item.get(key) for key in SOLD}


# ---------------------------------------------------------------------------
# 1. Field round-trip
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_state_fields_round_trip_through_get_merge_put(probe: _Probe) -> None:
    """Lend, change the loan, end it, mark gone as Sold, bring it back: the other fields stay."""
    item = await probe.item(
        "Probe drill",
        notes="Bought at the hardware store",
        serialNumber="SN-123",
        manufacturer="Bosch",
        fields=[
            {"type": "text", "name": "Barcode", "textValue": "4006381333931"},
            {"type": "number", "name": "Warranty years", "numberValue": 3},
            {"type": "boolean", "name": "Fragile", "booleanValue": True},
            {"type": "text", "name": "Colour", "textValue": "green"},
        ],
    )
    others = {field["id"]: field for field in item["fields"]}
    assert len(others) == 4

    def assert_others_kept(readback: dict[str, Any]) -> None:
        kept = {field["id"]: field for field in readback["fields"] if field["id"] in others}
        assert kept == others, "every other custom field keeps its id, type and value"
        assert (readback["notes"], readback["serialNumber"], readback["manufacturer"]) == (
            "Bought at the hardware store",
            "SN-123",
            "Bosch",
        )

    # Lend: three new text fields appended.
    lent = await probe.put_fields(item, {"Lent to": "Jonas", "Lent since": "2026-12-01", "Due back": "2026-12-15"})
    assert_others_kept(lent)
    lent_fields = _by_name(lent)
    assert {name: (lent_fields[name]["type"], lent_fields[name]["textValue"]) for name in STATE_LENT} == {
        "Lent to": ("text", "Jonas"),
        "Lent since": ("text", "2026-12-01"),
        "Due back": ("text", "2026-12-15"),
    }
    assert all(lent_fields[name]["id"] for name in STATE_LENT)
    print("\nlent fields:", [lent_fields[name] for name in STATE_LENT])

    # Change the loan (new borrower, no due date): changed fields keep their id, a dropped one is gone.
    changed = await probe.put_fields(lent, {"Lent to": "Ben", "Lent since": "2026-12-20", "Due back": None})
    assert_others_kept(changed)
    changed_fields = _by_name(changed)
    assert "Due back" not in changed_fields
    assert changed_fields["Lent to"]["id"] == lent_fields["Lent to"]["id"]
    assert changed_fields["Lent to"]["textValue"] == "Ben"
    assert changed_fields["Lent since"]["id"] == lent_fields["Lent since"]["id"]

    # Gone as Sold while lent: the loan ends, archived + sold fields + gone fields set in one PUT.
    sold = {"archived": True, "soldDate": "2026-12-19", "soldTo": "Max", "soldPrice": 40.5, "soldNotes": "eBay"}
    gone = await probe.put_fields(
        changed,
        {"Lent to": None, "Lent since": None, "Gone reason": "Sold", "Gone date": "2026-12-19"},
        **sold,
    )
    assert_others_kept(gone)
    assert _sold(gone) == sold
    assert {"Lent to", "Lent since"}.isdisjoint(_by_name(gone))
    assert _by_name(gone)["Gone reason"]["textValue"] == "Sold"

    # Any later GET-merge-PUT (here an unrelated notes edit) echoes archived and sold fields back intact.
    edited = await probe.put(gone, notes="Bought at the hardware store")
    assert _sold(edited) == sold
    assert_others_kept(edited)

    # A PUT that leaves archived and the sold fields out resets them all.
    partial = {key: value for key, value in entity_update_payload(edited).items() if key not in SOLD}
    await probe.client.update_item(probe.token, item["id"], partial)
    reset = await probe.get(item["id"])
    assert _sold(reset) == {"archived": False, "soldDate": "", "soldTo": "", "soldPrice": 0, "soldNotes": ""}
    assert_others_kept(reset)

    # Not gone after all: explicit clears. soldDate=None reads back as "", like never set.
    regone = await probe.put(reset, **sold)
    back = await probe.put_fields(
        regone,
        {"Gone reason": None, "Gone date": None},
        archived=False,
        soldDate=None,
        soldTo="",
        soldPrice=0,
        soldNotes="",
    )
    assert _sold(back) == {"archived": False, "soldDate": "", "soldTo": "", "soldPrice": 0, "soldNotes": ""}
    assert {"Gone reason", "Gone date"}.isdisjoint(_by_name(back))
    assert_others_kept(back)


@pytest.mark.asyncio
async def test_an_empty_text_value_keeps_the_field(probe: _Probe) -> None:
    """Clearing means dropping the entry: a field sent with ``textValue: ""`` stays, empty."""
    item = await probe.item("Probe empty field", fields=[{"type": "text", "name": "Lent to", "textValue": "Jonas"}])
    entry = _by_name(item)["Lent to"]
    emptied = await probe.put(item, fields=[{**entry, "textValue": ""}])
    assert _by_name(emptied)["Lent to"]["textValue"] == ""
    assert _by_name(emptied)["Lent to"]["id"] == entry["id"]


@pytest.mark.asyncio
async def test_sold_date_clears_with_null_empty_or_zero_date(probe: _Probe) -> None:
    item = await probe.item("Probe sold date", soldDate="2026-12-19")
    assert item["soldDate"] == "2026-12-19"
    for cleared in (None, "", "0001-01-01"):
        item = await probe.put(await probe.put(item, soldDate="2026-12-19"), soldDate=cleared)
        assert item["soldDate"] == "", cleared


# ---------------------------------------------------------------------------
# 2. Borrower seed
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_lent_to_values_shape(probe: _Probe) -> None:
    """``GET /entities/fields/values?field=Lent to``: what the Borrower list is seeded from."""
    run = uuid.uuid4().hex[:6]

    def lent(name: str) -> list[dict[str, Any]]:
        return [{"type": "text", "name": "Lent to", "textValue": name}]

    await probe.item("Probe A", fields=lent(f"Jonas {run}"))
    await probe.item("Probe B", fields=lent(f"jonas {run}"))
    await probe.item("Probe C", fields=lent(f" Jonas {run} "))
    await probe.item("Probe D", fields=lent(f"Ben {run}"))
    await probe.item("Probe E", fields=lent(f"Ben {run}"))
    archived = await probe.item("Probe F", archived=True, fields=lent(f"Lisa {run}"))
    await probe.item("Probe G", fields=lent(""))

    async def values(field: str) -> Any:
        response = await probe.client.client.get(
            f"{probe.client.base_url}/entities/fields/values",
            headers=probe.client._auth_headers(probe.token),
            params={"field": field},
        )
        assert response.status_code == 200, response.text
        return response.json()

    raw = await values("Lent to")
    print("\nfields/values?field=Lent to ->", raw)
    assert isinstance(raw, list)
    assert all(isinstance(value, str) for value in raw)
    ours = sorted(value for value in raw if run in value or value == "")

    # Exact duplicates collapse; case and surrounding spaces are kept apart; archived items count;
    # an empty value is included.
    assert ours == sorted([f"Jonas {run}", f"jonas {run}", f" Jonas {run} ", f"Ben {run}", f"Lisa {run}", ""])

    # The field name matches exactly: another case finds nothing.
    assert await values("lent to") == []

    # A deleted item's value is gone with it.
    await probe.client.delete_item(probe.token, archived["id"])
    probe.created.remove(archived["id"])
    assert f"Lisa {run}" not in await values("Lent to")


# ---------------------------------------------------------------------------
# 3. Photos for AI
# ---------------------------------------------------------------------------


def _companion_upload(path_name: str) -> bytes:
    """A camera photo as the companion's scan flow uploads it (default quality: medium)."""
    compressed, _mime = compress_image_for_upload((ASSETS_DIR / path_name).read_bytes(), 1920, 75)
    return compressed


async def _photo_item(probe: _Probe) -> dict[str, Any]:
    """An item with 5 photos: 3 raw 4032x3024 camera JPEGs (~3.5 MB, as uploaded through
    Homebox's own UI), one companion-compressed copy and one 1600x1200 JPEG (~240 KB)."""
    item = await probe.item("Probe photo item")
    photos = [
        ("raw-1.jpg", (ASSETS_DIR / "single_item_single_image.jpg").read_bytes()),
        ("raw-2.jpg", (ASSETS_DIR / "single_item_multi_image_1.jpg").read_bytes()),
        ("raw-3.jpg", (ASSETS_DIR / "single_item_multi_image_2.jpg").read_bytes()),
        ("companion.jpg", _companion_upload("single_item_single_image.jpg")),
        ("small.jpg", (ASSETS_DIR / "multi_item_single_image.jpg").read_bytes()),
    ]
    for name, data in photos:
        await probe.client.upload_attachment(probe.token, item["id"], data, name)
    return item


async def _photos_as_data_uris(probe: _Probe, item_id: str) -> tuple[list[str], dict[str, Any]]:
    """What a "fill from photos" call does before the model: GET the item, fetch its photos
    in parallel, encode each as the existing /tools/vision/analyze path does."""
    # The client's shared rate limiter (30/s, burst 10) also throttles get_attachment: let the
    # bucket refill after the uploads so the timing is that of a page opened later.
    await asyncio.sleep(1)
    started = time.perf_counter()
    item = await probe.get(item_id)
    photos = [a for a in item["attachments"] if a["type"] == "photo"]
    fetched = await asyncio.gather(*(probe.client.get_attachment(probe.token, item_id, a["id"]) for a in photos))
    fetch_s = time.perf_counter() - started

    uris, encode_s = [], []
    for data, mime in fetched:
        started = time.perf_counter()
        uris.append(encode_image_bytes_to_data_uri(data, mime))
        encode_s.append(round(time.perf_counter() - started, 3))

    stats = {
        "attachment_keys": sorted(photos[0]),
        "titles": [(a["title"], a["primary"]) for a in photos],
        "stored_bytes": [len(data) for data, _ in fetched],
        "mime": sorted({mime for _, mime in fetched}),
        "sent_bytes": [len(base64.b64decode(uri.split(",", 1)[1])) for uri in uris],
        "sent_dims": [Image.open(io.BytesIO(base64.b64decode(uri.split(",", 1)[1]))).size for uri in uris],
        "data_uri_chars": sum(len(uri) for uri in uris),
        "fetch_s": round(fetch_s, 3),
        "encode_s": encode_s,
    }
    return uris, stats


@pytest.mark.asyncio
async def test_photos_fetch_and_compress_for_the_analyzer(probe: _Probe) -> None:
    item = await _photo_item(probe)
    uris, stats = await _photos_as_data_uris(probe, item["id"])
    print("\nphotos for AI:", stats)

    assert len(uris) == 5
    # Homebox stores the uploaded bytes as they are (no resize on its side).
    assert max(stats["stored_bytes"]) > 3_000_000
    # The analyzer path caps the long side at 2048 px, JPEG q85.
    assert all(max(dims) <= 2048 for dims in stats["sent_dims"])
    assert max(stats["sent_bytes"]) < 1_000_000


@pytest.mark.asyncio
async def test_analyzer_latency_on_item_photos(probe: _Probe) -> None:
    from homebox_companion.core import config
    from homebox_companion.tools.vision import analyze_item_details_from_images

    if not config.settings.effective_llm_api_key:
        pytest.skip("No HBC_LLM_API_KEY: model latency is unmeasured (fetch + compress is measured above).")

    item = await _photo_item(probe)
    uris, stats = await _photos_as_data_uris(probe, item["id"])
    timings = {}
    for count in (3, 5):
        started = time.perf_counter()
        result = await analyze_item_details_from_images(
            uris[:count], item_name="Probe photo item", item_description=None
        )
        timings[count] = round(time.perf_counter() - started, 2)
        assert result.name
    print(f"\nanalyzer on {config.settings.llm_model or 'default model'}: {timings} s; fetch+encode {stats}")
