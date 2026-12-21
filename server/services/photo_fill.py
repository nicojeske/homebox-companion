"""Read an item's photos with the vision model and offer values for its empty fields.

Reusable by any caller that has the item (the item page's "Fill empty fields from photos", later
Cleanup's photo fix). Never writes: it returns suggestions, and the caller decides what to save.
"""

from __future__ import annotations

import asyncio
from typing import TYPE_CHECKING, Any

from loguru import logger

from homebox_companion import analyze_item_details_from_images, encode_image_bytes_to_data_uri
from server.schemas.photo_fill import PhotoFillReplacements, PhotoFillResponse, PhotoFillSuggestions

if TYPE_CHECKING:
    from homebox_companion import HomeboxClient
    from server.dependencies import VisionContext

MAX_PHOTOS = 4
"""Photos sent per call: primary first, then upload order (spec #40 probe: ~3 MB of base64 worst case)."""


def _blank(value: Any) -> bool:
    return value is None or (isinstance(value, str) and not value.strip())


def empty_fields(item: dict[str, Any]) -> set[str]:
    """Names (``PhotoFillSuggestions`` fields) of the fillable fields the item has empty.

    A price of 0 is empty (Homebox stores 0 for none); Tags count as empty with no Tag at all.
    """
    empty = {
        name
        for name, key in (
            ("description", "description"),
            ("manufacturer", "manufacturer"),
            ("model_number", "modelNumber"),
            ("serial_number", "serialNumber"),
            ("purchase_from", "purchaseFrom"),
            ("notes", "notes"),
        )
        if _blank(item.get(key))
    }
    if not item.get("purchasePrice"):
        empty.add("purchase_price")
    if not (item.get("tags") or item.get("labels")):
        empty.add("tags")
    return empty


def _same(a: Any, b: Any) -> bool:
    """Equal ignoring case and any whitespace."""
    return "".join(str(a or "").split()).casefold() == "".join(str(b or "").split()).casefold()


def _replacements(item: dict[str, Any], details: Any) -> PhotoFillReplacements:
    """The AI's Name, Manufacturer, Model and Description where they differ from a filled value."""
    values: dict[str, str] = {}
    for name, key, offered in (
        ("name", "name", details.name),
        ("manufacturer", "manufacturer", details.manufacturer),
        ("model_number", "modelNumber", details.model_number),
        ("description", "description", details.description),
    ):
        current = item.get(key)
        if _blank(current) or _blank(offered) or _same(current, offered):
            continue  # an empty field gets a plain suggestion, not a replacement
        values[name] = offered.strip()
    return PhotoFillReplacements(**values)


def photo_attachments(item: dict[str, Any]) -> list[dict[str, Any]]:
    """The item's photo attachments to look at: primary first, then upload order, capped."""
    photos = [a for a in item.get("attachments") or [] if a.get("type") == "photo"]
    photos.sort(key=lambda a: not a.get("primary"))  # stable: keeps upload order within each group
    return photos[:MAX_PHOTOS]


def _tag_names(details_tag_ids: list[str] | None, suggested: list[str] | None, ctx: VisionContext) -> list[str]:
    by_id = {t["id"]: t["name"] for t in ctx.tags}
    names = [by_id[i] for i in details_tag_ids or [] if i in by_id and i != ctx.default_tag_id]
    names += [n.strip() for n in suggested or [] if n and n.strip()]
    seen: set[str] = set()
    unique: list[str] = []
    for name in names:
        if name.casefold() not in seen:
            seen.add(name.casefold())
            unique.append(name)
    return unique


async def fill_from_photos(
    client: HomeboxClient, token: str, item: dict[str, Any], ctx: VisionContext, *, replace: bool = False
) -> PhotoFillResponse:
    """Analyse the item's photos and return values for its empty fields.

    With ``replace`` (Photo fix) it also returns replacements for filled Name, Manufacturer, Model
    and Description, and runs even when no field is empty.
    """
    wanted = empty_fields(item)
    photos = photo_attachments(item)
    if (not wanted and not replace) or not photos:
        return PhotoFillResponse(photoCount=len(photos), suggestions=PhotoFillSuggestions())

    blobs = await asyncio.gather(*(client.get_attachment(token, item["id"], p["id"]) for p in photos))
    data_uris = [await asyncio.to_thread(encode_image_bytes_to_data_uri, data, mime) for data, mime in blobs]

    logger.info(f"Filling {sorted(wanted)} of item {item['id']} from {len(data_uris)} photos")
    details = await analyze_item_details_from_images(
        image_data_uris=data_uris,
        item_name=item.get("name") or "",
        item_description=item.get("description") or None,
        tags=ctx.tags,
        field_preferences=ctx.field_preferences,
        output_language=ctx.output_language,
        custom_fields=ctx.custom_fields,
    )

    offered = {
        "description": details.description,
        "manufacturer": details.manufacturer,
        "model_number": details.model_number,
        "serial_number": details.serial_number,
        "purchase_price": details.purchase_price,
        "purchase_from": details.purchase_from,
        "notes": details.notes,
    }
    values: dict[str, Any] = {
        name: value for name, value in offered.items() if name in wanted and not _blank(value) and value != 0
    }
    if "tags" in wanted:
        values["tags"] = _tag_names(details.tag_ids, details.suggested_tags, ctx)
    return PhotoFillResponse(
        photoCount=len(photos),
        suggestions=PhotoFillSuggestions(**values),
        replacements=_replacements(item, details) if replace else PhotoFillReplacements(),
    )
