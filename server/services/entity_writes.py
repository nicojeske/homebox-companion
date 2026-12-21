"""Writing Homebox entities (items and locations) without losing what the write doesn't name.

GET-merge-PUT: every write starts from ``entity_update_payload`` (the library's
``homebox_companion.homebox.payloads``, which says why) and changes only what it means to change.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from fastapi import HTTPException

from homebox_companion.core.exceptions import HomeboxAPIError
from homebox_companion.homebox.payloads import entity_update_payload
from server.services import location_asset_ids
from server.services.asset_ids import format_asset_id
from server.services.item_fields import merge_custom_fields

if TYPE_CHECKING:
    from homebox_companion import HomeboxClient
    from server.schemas.items import ItemUpdateRequest


def is_location(entity: dict[str, Any]) -> bool:
    return bool((entity.get("entityType") or {}).get("isLocation"))


def item_update_payload(full_item: dict[str, Any], changes: ItemUpdateRequest) -> dict[str, Any]:
    """The full-replace PUT body for an item: the item as it is, overlaid with only the
    fields the caller set (custom fields merged by name, every other field id kept)."""
    payload = entity_update_payload(full_item)
    overlay = changes.model_dump(by_alias=True, exclude_unset=True)
    field_changes = overlay.pop("fields", None)
    payload.update(overlay)
    payload["fields"] = merge_custom_fields(full_item.get("fields"), field_changes)
    return payload


def is_missing(error: HomeboxAPIError) -> bool:
    """Homebox says 404 for an unknown id and 400 for one that is not even a UUID: both are "not there"."""
    return error.context.get("status_code") in (400, 404)


async def get_entity_or_404(client: HomeboxClient, token: str, entity_id: str, what: str = "Item") -> dict[str, Any]:
    """Fetch a full entity, mapping a Homebox 404 to a companion 404 ("<what> not found").

    ``HomeboxAPIError`` is otherwise handled globally (server/app.py) and returned as a 502
    regardless of Homebox's actual status: right for genuine upstream errors, but a missing
    entity deserves its own 404.
    """
    try:
        return await client.get_item(token, entity_id)
    except HomeboxAPIError as e:
        if is_missing(e):
            raise HTTPException(status_code=404, detail=f"{what} not found") from e
        raise


async def put_entity(client: HomeboxClient, token: str, entity: dict[str, Any], **changes: Any) -> dict[str, Any]:
    """GET-merge-PUT: write ``entity`` (as GET returned it) back with ``changes`` applied; the
    entity as Homebox answers the write."""
    payload = entity_update_payload(entity)
    payload.update(changes)
    return await client.update_item(token, entity["id"], payload)


async def put_asset_id(client: HomeboxClient, token: str, entity: dict[str, Any], number: int) -> None:
    """Write ``number`` as the Asset ID of an item or location (0 = none), keeping the rest.

    Set directly as Homebox's printed form: a restored automatic-zone number ("1000-005") is
    not a form request models normalise, and the rule for it is the caller's.
    """
    await put_entity(client, token, entity, assetId=format_asset_id(number))
    if is_location(entity):
        location_asset_ids.forget()


def require_unchanged(unchanged: bool, detail: str) -> None:
    """An Undo only goes ahead while the entity still carries what the write put there (409)."""
    if not unchanged:
        raise HTTPException(status_code=409, detail=detail)
