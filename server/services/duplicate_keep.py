"""The duplicate keep (spec #45, Cleanup): one call that keeps one item of a Likely duplicate group.

Five steps, in this order, and the deletes last: ``attachments`` (copy each listed attachment of a
deleted item onto the kept one with its ``type`` and title; the first copied photo is made primary
exactly when the kept item has no primary photo; then wait for every image's thumbnail, so nothing
is deleted while Homebox still works on one), ``asset_ids`` (clear the deleted items' asset IDs, so
the number the kept item takes is free), ``write`` (the kept item's one GET-merge-PUT through the
item state service: fills, takes, the union of Tags, the Asset ID), ``children`` (the items inside a
deleted duplicate, a container, move into the kept item with their state kept, gone ones too, so
the delete orphans nothing) and ``delete``.

A step that fails stops the run: the later ones are ``skipped`` and nothing was deleted. The caller
retries with the ``done`` steps (not run again) and, for a failed ``attachments`` step, the
``copied`` ids (not copied twice). Every step is safe to run again anyway: a clear of a cleared
asset ID, the write (fills only on what is empty, the Tags a union) and a delete of an item that is
already gone change nothing.
"""

from __future__ import annotations

import asyncio
from datetime import date
from typing import TYPE_CHECKING, Any, get_args

from fastapi import HTTPException
from loguru import logger

from homebox_companion.core.exceptions import HomeboxAPIError
from homebox_companion.core.messages import plain_reason
from server.schemas.cleanup import KeepMove, KeepRequest, KeepResponse, KeepStep, KeepStepResult
from server.services.asset_ids import is_tagged
from server.services.companion_fields import DUE_BACK_FIELD, LENT_SINCE_FIELD, LENT_TO_FIELD
from server.services.entity_writes import get_entity_or_404, is_missing, put_asset_id
from server.services.item_state import Keep, Relocate, change_item_state

if TYPE_CHECKING:
    from homebox_companion import HomeboxClient

STEPS: tuple[KeepStep, ...] = get_args(KeepStep)

_ENTITY_KEYS = {
    "name": "name",
    "manufacturer": "manufacturer",
    "modelNumber": "modelNumber",
    "serialNumber": "serialNumber",
    "description": "description",
    "notes": "notes",
}
"""The Keep summary's plain-text keys and the ``EntityUpdate`` key each one writes."""
_LOAN_FIELDS = (LENT_TO_FIELD, LENT_SINCE_FIELD, DUE_BACK_FIELD)
_THUMBNAIL_WAIT = 10.0
_THUMBNAIL_POLL = 0.2


def _split(moves: list[KeepMove]) -> tuple[dict[str, Any], dict[str, str]]:
    """The moves as ``EntityUpdate`` values and custom field values (422 for a key it doesn't know)."""
    entity: dict[str, Any] = {}
    fields: dict[str, str] = {}
    for move in moves:
        if move.key in _ENTITY_KEYS:
            entity[_ENTITY_KEYS[move.key]] = move.value
        elif move.key == "location" and isinstance(move.raw, str):
            entity["parentId"] = move.raw
        elif move.key == "loan" and isinstance(move.raw, dict):
            fields.update({name: move.raw[name] for name in _LOAN_FIELDS if move.raw.get(name)})
        elif move.key.startswith("field:") and len(move.key) > len("field:"):
            fields[move.key.removeprefix("field:")] = move.value
        else:
            raise HTTPException(status_code=422, detail=f"Cannot keep {move.key}")
    return entity, fields


def build_keep(request: KeepRequest) -> Keep:
    """The kept item's write, from the request's fills and takes (422 for a key that isn't one)."""
    fills, field_fills = _split(request.fills)
    takes, field_takes = _split(request.takes)
    # A taken location is a plain parentId: the kept item keeps its loan or gone state.
    return Keep(
        fills=fills,
        takes=takes,
        field_fills=field_fills,
        field_takes=field_takes,
        add_tag_ids=request.addTagIds,
        asset_id=request.assetId,
    )


def _reason(error: Exception) -> str:
    if isinstance(error, HTTPException):
        return str(error.detail)
    return plain_reason(error)


async def _wait_for_thumbnails(client: HomeboxClient, token: str, item_id: str) -> None:
    waited = 0.0
    while True:
        item = await client.get_item(token, item_id)
        images = [a for a in item.get("attachments") or [] if str(a.get("mimeType", "")).startswith("image/")]
        if all(a.get("thumbnail") for a in images):
            return
        if waited >= _THUMBNAIL_WAIT:
            raise RuntimeError("Homebox is still making thumbnails; try again in a moment")
        await asyncio.sleep(_THUMBNAIL_POLL)
        waited += _THUMBNAIL_POLL


async def _copy_attachments(client: HomeboxClient, token: str, request: KeepRequest, copied: list[str]) -> None:
    pending = [a for a in request.attachments if a.attachmentId not in copied]
    if pending:
        kept = await get_entity_or_404(client, token, request.keptId)
        has_primary = any(a.get("primary") and a.get("type") == "photo" for a in kept.get("attachments") or [])
        sources: dict[str, dict[str, Any]] = {}
        for wanted in pending:
            if wanted.fromId not in sources:
                sources[wanted.fromId] = await get_entity_or_404(client, token, wanted.fromId)
            meta = next(
                (a for a in sources[wanted.fromId].get("attachments") or [] if a["id"] == wanted.attachmentId), None
            )
            if meta is None:
                raise RuntimeError(f"Attachment {wanted.attachmentId} is not on that item any more")
            content, content_type = await client.get_attachment(token, wanted.fromId, wanted.attachmentId)
            kind = meta.get("type") or "photo"
            primary = kind == "photo" and not has_primary
            await client.upload_attachment(
                token,
                request.keptId,
                content,
                meta.get("title") or "attachment",
                meta.get("mimeType") or content_type,
                kind,
                primary=primary,
            )
            has_primary = has_primary or primary
            copied.append(wanted.attachmentId)
    await _wait_for_thumbnails(client, token, request.keptId)


async def _clear_asset_ids(client: HomeboxClient, token: str, request: KeepRequest) -> None:
    for item_id in request.deleteIds:
        try:
            item = await client.get_item(token, item_id)
        except HomeboxAPIError as error:
            if is_missing(error):
                continue
            raise
        if is_tagged(item.get("assetId")):
            await put_asset_id(client, token, item, 0)


async def _children(client: HomeboxClient, token: str, parent_id: str) -> list[str]:
    """The ids of everything directly inside ``parent_id`` (gone ones too), page by page."""
    found: list[str] = []
    page = 1
    while True:
        answer = await client.list_items(token, location_id=parent_id, page=page, page_size=100, include_archived=True)
        batch = answer.get("items") or []
        found.extend(str(entry["id"]) for entry in batch)
        if not batch or len(found) >= int(answer.get("total") or 0):
            return found
        page += 1


async def _move_children(client: HomeboxClient, token: str, request: KeepRequest, today: date) -> None:
    """Put what sits inside a deleted duplicate into the kept item, keeping loans and gone state. An
    item that is in the kept item already (an earlier attempt) is skipped."""
    for parent_id in request.deleteIds:
        try:
            children = await _children(client, token, parent_id)
        except HomeboxAPIError as error:
            if is_missing(error):
                continue
            raise
        for child_id in children:
            if child_id in (request.keptId, *request.deleteIds):
                continue
            try:
                await change_item_state(client, token, child_id, Relocate(request.keptId, container=True), today=today)
            except HTTPException as error:
                if error.status_code != 409:
                    raise


async def _delete(client: HomeboxClient, token: str, request: KeepRequest) -> None:
    for item_id in request.deleteIds:
        try:
            await client.delete_item(token, item_id)
        except HomeboxAPIError as error:
            if not is_missing(error):
                raise


async def keep_duplicates(client: HomeboxClient, token: str, request: KeepRequest, *, today: date) -> KeepResponse:
    """Run the keep (module docstring). 422 for a plan that cannot be written; every other failure
    is a step's ``failed`` result, so the caller can show it and Retry."""
    keep = build_keep(request)
    copied = list(request.copied)

    async def attachments() -> None:
        await _copy_attachments(client, token, request, copied)

    async def asset_ids() -> None:
        await _clear_asset_ids(client, token, request)

    async def write() -> None:
        await change_item_state(client, token, request.keptId, keep, today=today)

    async def children() -> None:
        await _move_children(client, token, request, today)

    async def delete() -> None:
        await _delete(client, token, request)

    runners = {
        "attachments": attachments,
        "asset_ids": asset_ids,
        "write": write,
        "children": children,
        "delete": delete,
    }
    results: list[KeepStepResult] = []
    failed = False
    for step in STEPS:
        if failed:
            results.append(KeepStepResult(step=step, status="skipped"))
            continue
        if step not in request.done:
            try:
                await runners[step]()
            except Exception as error:
                logger.warning(f"Keep of {request.keptId} failed at {step}: {_reason(error)}")
                results.append(KeepStepResult(step=step, status="failed", detail=_reason(error), copied=copied))
                failed = True
                continue
        results.append(KeepStepResult(step=step, status="done", copied=copied if step == "attachments" else []))
    return KeepResponse(ok=not failed, steps=results)
