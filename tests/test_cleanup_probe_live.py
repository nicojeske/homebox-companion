"""Probes before Cleanup's duplicate keep and Tag delete (spec #45, ticket #146), against Homebox 0.26.1.

**1. Copying attachments between items** (the duplicate keep copies every attachment of the
deleted items to the kept one): download with ``get_attachment``, upload with
``upload_attachment``.

- **Type:** the upload's ``type`` form field is kept as given (``photo``, ``manual``,
  ``receipt``, ``warranty``, ``attachment`` all round-trip). Left out, Homebox guesses from the
  name's extension (``.jpg`` → ``photo``, ``.pdf`` → ``attachment``, not ``manual``), so a copy
  must always send the source's ``type``.
- **Name:** the attachment's ``title`` is the ``name`` form field, not the multipart file name,
  and survives as sent (spaces, umlauts, brackets). Copy with ``name = source title``.
- **Content and MIME type:** the bytes come back identical. ``mimeType`` is sniffed from the
  content, not taken from the upload's header (``%PDF`` alone reads as ``text/plain``, a real
  ``%PDF-1.4`` header as ``application/pdf``), so a byte-exact copy keeps it.
- **Primary photo:** an upload without ``primary`` becomes primary **only when the item has no
  photo at all** (attachments of other types don't count). An item that has photos but no
  primary (its primary was deleted, which promotes nothing) gets a non-primary copy.
  ``primary=true`` on the upload makes the copy primary in the same call and un-flags the old
  primary; on any type other than ``photo`` it is ignored. So the keep sends ``primary=true``
  on its first copied photo exactly when the kept item has no primary photo, and never
  otherwise (copying the source's flag would steal the kept item's primary).
  ``upload_attachment`` has no ``primary`` parameter today.
- Thumbnails are made for every image, whatever its ``type``; non-images never get one.
  Every photo here is left to get its thumbnail before anything is deleted (see the hazard in
  docs/homebox-api.md).

**2. Deleting a Tag** (``DELETE /tags/{id}``):

- **Homebox never refuses:** a Tag carried by items (archived ones included) is deleted with
  204 and silently taken off every item; their other Tags stay. ``only_if_unused`` has to be
  checked by the companion before it deletes.
- **Item ``updatedAt`` does not move**, on the full record or the summary, so the search
  index's refresh never re-fetches the items it was taken off.
- Deleting it again answers 204 (a retry is safe); ``GET /tags/{id}`` answers 404, and a PUT
  whose ``tagIds`` still names it answers 404 (a write built from a stale read fails).
- **Usage:** ``GET /entities?tags=<id>&includeArchived=true`` lists every item carrying the Tag
  (archived ones only with ``includeArchived``), **but also every item carrying a child Tag**
  (Tags nest through ``parentId`` in 0.26). ``GET /groups/statistics/tags`` gives each Tag's
  price ``total``, not an item count.
- Deleting a parent Tag moves its children to the top level (``parentId`` becomes the zero
  UUID); items carrying a child keep it.

Run with: uv run pytest -m live tests/test_cleanup_probe_live.py
"""

from __future__ import annotations

import asyncio
import io
from dataclasses import dataclass, field
from typing import Any

import httpx
import pytest
import pytest_asyncio
from PIL import Image

from homebox_companion import HomeboxClient, ItemCreate
from homebox_companion.homebox.payloads import entity_update_payload

pytestmark = pytest.mark.live

ZERO_UUID = "00000000-0000-0000-0000-000000000000"
PDF = b"%PDF-1.4\n% probe manual\n%%EOF\n"


def _jpeg(colour: str) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (32, 32), colour).save(buffer, "JPEG")
    return buffer.getvalue()


@dataclass
class _Probe:
    client: HomeboxClient
    token: str
    location_id: str
    created_items: list[str]
    created_tags: list[str] = field(default_factory=list)

    @property
    def headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.token}"}

    async def item(self, name: str, tag_ids: list[str] | None = None) -> dict[str, Any]:
        made = await self.client.create_item(
            self.token, ItemCreate(name=name, parentId=self.location_id, tagIds=tag_ids)
        )
        self.created_items.append(made["id"])
        return await self.get(made["id"])

    async def tag(self, name: str, parent_id: str | None = None) -> dict[str, Any]:
        body: dict[str, Any] = {"name": name}
        if parent_id:
            body["parentId"] = parent_id
        response = await self.client.client.post(f"{self.client.base_url}/tags", headers=self.headers, json=body)
        response.raise_for_status()
        self.created_tags.append(response.json()["id"])
        return response.json()

    async def get(self, item_id: str) -> dict[str, Any]:
        return await self.client.get_item(self.token, item_id)

    async def settled(self, item_id: str) -> dict[str, Any]:
        """The item once every image on it has its thumbnail (safe to delete from then on)."""
        for _ in range(100):
            item = await self.get(item_id)
            images = [a for a in item["attachments"] if a["mimeType"].startswith("image/")]
            if all(a.get("thumbnail") for a in images):
                return item
            await asyncio.sleep(0.1)
        raise AssertionError("Homebox made no thumbnail within 10 s")

    async def upload(
        self,
        item_id: str,
        content: bytes,
        name: str,
        *,
        type_: str | None,
        primary: bool | None = None,
        file_name: str | None = None,
    ) -> dict[str, Any]:
        """A raw upload, so the form fields the client doesn't send yet (``primary``) can be tried."""
        data: dict[str, str] = {"name": name}
        if type_ is not None:
            data["type"] = type_
        if primary is not None:
            data["primary"] = "true" if primary else "false"
        response = await self.client.client.post(
            f"{self.client.base_url}/entities/{item_id}/attachments",
            headers=self.headers,
            files={"file": (file_name or name, content, "application/octet-stream")},
            data=data,
        )
        response.raise_for_status()
        return await self.settled(item_id)

    async def copy(self, source_id: str, attachment: dict[str, Any], target_id: str) -> dict[str, Any]:
        """Copy one attachment as the duplicate keep would: same bytes, ``type`` and ``title``."""
        content, mime = await self.client.get_attachment(self.token, source_id, attachment["id"])
        await self.client.upload_attachment(
            self.token, target_id, content, attachment["title"], mime, attachment_type=attachment["type"]
        )
        return await self.settled(target_id)

    async def content(self, item_id: str, attachment_id: str) -> bytes:
        return (await self.client.get_attachment(self.token, item_id, attachment_id))[0]

    async def entities(self, **params: str) -> list[dict[str, Any]]:
        response = await self.client.client.get(f"{self.client.base_url}/entities", headers=self.headers, params=params)
        response.raise_for_status()
        return response.json()["items"]

    async def read_tag(self, tag_id: str) -> httpx.Response:
        return await self.client.client.get(f"{self.client.base_url}/tags/{tag_id}", headers=self.headers)

    async def delete_tag(self, tag_id: str) -> httpx.Response:
        return await self.client.client.delete(f"{self.client.base_url}/tags/{tag_id}", headers=self.headers)


@pytest_asyncio.fixture
async def probe(homebox_api_url: str, homebox_credentials: tuple[str, str], cleanup_items: list[str]):
    async with HomeboxClient(base_url=homebox_api_url) as client:
        token = (await client.login(*homebox_credentials))["token"]
        locations = await client.list_locations(token)
        made = _Probe(client, token, locations[0]["id"], cleanup_items)
        try:
            yield made
        finally:
            for tag_id in made.created_tags:
                await made.delete_tag(tag_id)  # 204 also when already gone


def _primary(item: dict[str, Any]) -> dict[str, Any] | None:
    return next((a for a in item["attachments"] if a["primary"]), None)


# ---------------------------------------------------------------------------
# 1. Copying attachments
# ---------------------------------------------------------------------------

# A manual first, so the photo isn't the source's first upload either.
SOURCE_FILES = [
    ("Bedienungsanleitung (DE).pdf", PDF, "manual"),
    ("Küche Foto 1.jpg", _jpeg("red"), "photo"),
    ("Kassenbon März.pdf", PDF, "receipt"),
    ("Garantie.pdf", PDF, "warranty"),
    ("Datenblatt.pdf", PDF, "attachment"),
]


async def _source(probe: _Probe) -> dict[str, Any]:
    source = await probe.item("Probe duplicate source")
    for name, content, type_ in SOURCE_FILES:
        source = await probe.upload(source["id"], content, name, type_=type_)
    return source


@pytest.mark.asyncio
async def test_copy_to_an_item_without_photo_keeps_type_name_content_and_makes_the_photo_primary(
    probe: _Probe,
) -> None:
    source = await _source(probe)
    target = await probe.item("Probe duplicate kept, no photo")

    for attachment in source["attachments"]:
        target = await probe.copy(source["id"], attachment, target["id"])

    copied = target["attachments"]
    assert [(a["title"], a["type"]) for a in copied] == [(name, type_) for name, _, type_ in SOURCE_FILES]
    assert [a["mimeType"] for a in copied] == [a["mimeType"] for a in source["attachments"]]
    assert copied[0]["mimeType"] == "application/pdf"
    for original, copy in zip(source["attachments"], copied, strict=True):
        assert await probe.content(target["id"], copy["id"]) == await probe.content(source["id"], original["id"])

    # The manual went first and stayed non-primary; the first photo became primary by itself.
    photo = next(a for a in copied if a["type"] == "photo")
    assert [a["id"] for a in copied if a["primary"]] == [photo["id"]]
    assert target["imageId"] == photo["id"]
    # The source is untouched.
    assert await probe.get(source["id"]) == source


@pytest.mark.asyncio
async def test_copy_to_an_item_with_a_primary_keeps_its_primary(probe: _Probe) -> None:
    source = await _source(probe)
    target = await probe.item("Probe duplicate kept, with photo")
    target = await probe.upload(target["id"], _jpeg("blue"), "own.jpg", type_="photo")
    own = _primary(target)
    assert own is not None

    source_photo = _primary(source)
    assert source_photo is not None
    target = await probe.copy(source["id"], source_photo, target["id"])

    assert _primary(target) == own
    assert target["imageId"] == own["id"]
    assert [a["primary"] for a in target["attachments"]] == [True, False]


@pytest.mark.asyncio
async def test_an_item_with_photos_but_no_primary_needs_primary_on_the_upload(probe: _Probe) -> None:
    target = await probe.item("Probe duplicate kept, primary deleted")
    target = await probe.upload(target["id"], _jpeg("red"), "a.jpg", type_="photo")
    target = await probe.upload(target["id"], _jpeg("blue"), "b.jpg", type_="photo")
    first = _primary(target)
    assert first is not None
    await probe.client.delete_attachment(probe.token, target["id"], first["id"])  # thumbnail made: safe
    target = await probe.get(target["id"])
    assert _primary(target) is None
    assert "imageId" not in target

    # Without the flag a photo upload stays non-primary: the item already has a photo.
    target = await probe.upload(target["id"], _jpeg("green"), "c.jpg", type_="photo")
    assert _primary(target) is None

    # ``primary=true`` makes it primary in the same call.
    target = await probe.upload(target["id"], _jpeg("yellow"), "d.jpg", type_="photo", primary=True)
    made = _primary(target)
    assert made is not None
    assert made["title"] == "d.jpg"
    assert target["imageId"] == made["id"]


@pytest.mark.asyncio
async def test_primary_true_takes_over_and_is_ignored_on_other_types(probe: _Probe) -> None:
    target = await probe.item("Probe primary flag")
    target = await probe.upload(target["id"], PDF, "m.pdf", type_="manual", primary=True)
    assert _primary(target) is None
    assert "imageId" not in target

    # A ``primary=false`` photo on an item without photos still becomes primary.
    target = await probe.upload(target["id"], _jpeg("red"), "a.jpg", type_="photo", primary=False)
    first = _primary(target)
    assert first is not None
    assert first["title"] == "a.jpg"

    target = await probe.upload(target["id"], _jpeg("blue"), "b.jpg", type_="photo", primary=True)
    taken = _primary(target)
    assert taken is not None
    assert taken["title"] == "b.jpg"
    assert [a["title"] for a in target["attachments"] if a["primary"]] == ["b.jpg"]


@pytest.mark.asyncio
async def test_type_falls_back_to_the_extension_and_the_title_is_the_name_field(probe: _Probe) -> None:
    target = await probe.item("Probe attachment defaults")
    target = await probe.upload(target["id"], PDF, "manual.pdf", type_=None)
    target = await probe.upload(target["id"], _jpeg("red"), "photo.jpg", type_=None)
    target = await probe.upload(target["id"], _jpeg("blue"), "Name field.jpg", type_="photo", file_name="file.jpg")
    target = await probe.upload(target["id"], b"%PDF", "short.pdf", type_="manual")

    by_title = {a["title"]: a for a in target["attachments"]}
    assert by_title["manual.pdf"]["type"] == "attachment"
    assert by_title["photo.jpg"]["type"] == "photo"
    assert "file.jpg" not in by_title
    assert by_title["Name field.jpg"]["mimeType"] == "image/jpeg"
    # Sniffed from the bytes: the upload said application/octet-stream for every file.
    assert by_title["manual.pdf"]["mimeType"] == "application/pdf"
    assert by_title["short.pdf"]["mimeType"].startswith("text/plain")


# ---------------------------------------------------------------------------
# 2. Deleting a Tag
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_deleting_a_shared_tag_in_use_takes_it_off_its_items_and_keeps_their_other_tags(
    probe: _Probe,
) -> None:
    shared = await probe.tag("Probe shared tag")
    keep_a = await probe.tag("Probe keep A")
    keep_b = await probe.tag("Probe keep B")
    a = await probe.item("Probe tagged A", [shared["id"], keep_a["id"]])
    b = await probe.item("Probe tagged B (gone)", [shared["id"], keep_b["id"]])
    payload = entity_update_payload(b)
    payload["archived"] = True
    await probe.client.update_item(probe.token, b["id"], payload)
    b = await probe.get(b["id"])

    # Usage: archived carriers only show with includeArchived.
    assert {i["id"] for i in await probe.entities(tags=shared["id"])} == {a["id"]}
    assert {i["id"] for i in await probe.entities(tags=shared["id"], includeArchived="true")} == {a["id"], b["id"]}

    response = await probe.delete_tag(shared["id"])
    assert response.status_code == 204  # in use, deleted anyway

    after_a, after_b = await probe.get(a["id"]), await probe.get(b["id"])
    assert [t["id"] for t in after_a["tags"]] == [keep_a["id"]]
    assert [t["id"] for t in after_b["tags"]] == [keep_b["id"]]
    assert after_b["archived"] is True
    # Neither item's updatedAt moved, on the record or in the summary.
    assert (after_a["updatedAt"], after_b["updatedAt"]) == (a["updatedAt"], b["updatedAt"])
    summaries = {s["id"]: s for s in await probe.entities(includeArchived="true")}
    assert [t["id"] for t in summaries[a["id"]]["tags"]] == [keep_a["id"]]
    assert [t["id"] for t in summaries[b["id"]]["tags"]] == [keep_b["id"]]
    assert summaries[a["id"]]["updatedAt"] == a["updatedAt"]

    assert shared["id"] not in {t["id"] for t in await probe.client.list_tags(probe.token)}
    assert (await probe.read_tag(shared["id"])).status_code == 404
    assert (await probe.delete_tag(shared["id"])).status_code == 204  # a retry is safe

    # A write built from the item as read before the delete fails.
    stale = await probe.client.client.put(
        f"{probe.client.base_url}/entities/{a['id']}", headers=probe.headers, json=entity_update_payload(a)
    )
    assert stale.status_code == 404


@pytest.mark.asyncio
async def test_tag_filter_counts_child_tags_and_deleting_a_parent_lifts_its_children(probe: _Probe) -> None:
    parent = await probe.tag("Probe parent tag")
    child = await probe.tag("Probe child tag", parent_id=parent["id"])
    item = await probe.item("Probe child-tagged", [child["id"]])

    # The filter by the parent finds an item that carries only the child.
    assert {i["id"] for i in await probe.entities(tags=parent["id"], includeArchived="true")} == {item["id"]}
    # The statistics give a price total per Tag, not a count of items.
    stats = {s["id"]: s for s in (await probe.client.get_statistics_by_tag(probe.token))}
    assert stats[child["id"]]["total"] == 0

    assert (await probe.delete_tag(parent["id"])).status_code == 204
    lifted = (await probe.read_tag(child["id"])).json()
    assert lifted["parentId"] == ZERO_UUID
    assert [t["id"] for t in (await probe.get(item["id"]))["tags"]] == [child["id"]]


# ---------------------------------------------------------------------------
# 3. The duplicate keep (ticket #158), end to end
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_the_full_keep_copies_attachments_frees_the_asset_id_writes_and_deletes_last(probe: _Probe) -> None:
    from datetime import date

    from server.schemas.cleanup import KeepAttachment, KeepMove, KeepRequest
    from server.services.duplicate_keep import keep_duplicates

    tag_a = await probe.tag("Keep probe A")
    tag_b = await probe.tag("Keep probe B")
    kept = await probe.item("Probe keep kept", tag_ids=[tag_a["id"]])
    kept = await probe.upload(kept["id"], _jpeg("blue"), "own.jpg", type_="photo")
    other = await _source(probe)
    third = await probe.item("Probe keep third", tag_ids=[tag_b["id"]])
    third = await probe.upload(third["id"], _jpeg("green"), "third.jpg", type_="photo")
    # Both Tagged: the kept item's number goes spare, the other's moves over.
    for item, number in ((kept, 1990), (other, 1991)):
        payload = entity_update_payload(await probe.get(item["id"]))
        payload["assetId"] = f"{number // 1000:03d}-{number % 1000:03d}"
        await probe.client.update_item(probe.token, item["id"], payload)
    payload = entity_update_payload(await probe.get(third["id"]))
    payload["notes"] = "Bought at the market"
    await probe.client.update_item(probe.token, third["id"], payload)

    request = KeepRequest(
        keptId=kept["id"],
        deleteIds=[other["id"], third["id"]],
        takes=[KeepMove(key="notes", value="Bought at the market")],
        addTagIds=[tag_a["id"], tag_b["id"]],
        attachments=[
            *(KeepAttachment(fromId=other["id"], attachmentId=a["id"]) for a in other["attachments"]),
            KeepAttachment(fromId=third["id"], attachmentId=third["attachments"][0]["id"]),
        ],
        assetId="001-991",
    )

    response = await keep_duplicates(probe.client, probe.token, request, today=date(2026, 12, 21))

    assert response.ok, response
    result = await probe.get(kept["id"])
    assert [(a["title"], a["type"]) for a in result["attachments"]] == [
        ("own.jpg", "photo"),
        *[(name, type_) for name, _, type_ in SOURCE_FILES],
        ("third.jpg", "photo"),
    ]
    assert [a["title"] for a in result["attachments"] if a["primary"]] == ["own.jpg"]
    assert {t["id"] for t in result["tags"]} == {tag_a["id"], tag_b["id"]}
    assert result["notes"] == "Bought at the market"
    assert result["assetId"] == "001-991"
    for gone in (other, third):
        assert (
            await probe.client.client.get(f"{probe.client.base_url}/entities/{gone['id']}", headers=probe.headers)
        ).status_code == 404
