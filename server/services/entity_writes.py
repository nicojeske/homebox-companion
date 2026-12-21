"""Writing Homebox entities (items and locations) without losing what the write doesn't name.

Homebox 0.26's ``PUT /entities/{id}`` is a full replace (``UpdateByGroup`` in
``repo_entities.go`` sets every column of ``EntityUpdate`` from the body, deletes custom
fields whose ``id`` is missing, and resets omitted tags, dates and sold fields). So every
write starts from the entity as ``GET /entities/{id}`` returned it, echoes every field of
``EntityUpdate`` back, and changes only what it means to change: GET-merge-PUT.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from fastapi import HTTPException

from homebox_companion.core.exceptions import HomeboxAPIError
from server.services.asset_ids import format_asset_id
from server.services.item_fields import merge_custom_fields

if TYPE_CHECKING:
    from homebox_companion import HomeboxClient
    from server.schemas.items import ItemUpdateRequest

# ``EntityUpdate`` fields echoed verbatim from ``EntityOut`` (same JSON names on both).
_ECHOED = (
    "insured",
    "archived",
    "syncChildEntityLocations",
    "serialNumber",
    "modelNumber",
    "manufacturer",
    "lifetimeWarranty",
    "warrantyExpires",
    "warrantyDetails",
    "purchaseDate",
    "purchaseFrom",
    "purchasePrice",
    "soldDate",
    "soldTo",
    "soldPrice",
    "soldNotes",
    "notes",
)


def parent_ref(raw: dict[str, Any]) -> dict[str, Any]:
    """An entity's container, handling the 0.26 rename.

    Homebox 0.26 returns it under 'parent' on most endpoints (GET /entities/{id}, the
    /entities list), but the asset-search endpoint (GET /assets/{assetId}) still says
    'location'. Every read site that needs "where is this" goes through here.
    """
    return raw.get("parent") or raw.get("location") or {}


def is_location(entity: dict[str, Any]) -> bool:
    return bool((entity.get("entityType") or {}).get("isLocation"))


def entity_update_payload(entity: dict[str, Any]) -> dict[str, Any]:
    """The full-replace PUT body that writes ``entity`` (as GET returned it) back unchanged."""
    payload: dict[str, Any] = {
        "id": entity.get("id"),
        "name": entity.get("name") or "",
        "description": entity.get("description") or "",
        "quantity": entity.get("quantity", 1),
        "assetId": entity.get("assetId"),
        "parentId": parent_ref(entity).get("id"),
        "tagIds": [tag.get("id") for tag in (entity.get("tags") or []) if tag.get("id")],
        "fields": entity.get("fields") or [],
    }
    payload.update({key: entity[key] for key in _ECHOED if key in entity})
    entity_type_id = (entity.get("entityType") or {}).get("id")
    if entity_type_id:
        payload["entityTypeId"] = entity_type_id
    return payload


def item_update_payload(full_item: dict[str, Any], changes: ItemUpdateRequest) -> dict[str, Any]:
    """The full-replace PUT body for an item: the item as it is, overlaid with only the
    fields the caller set (custom fields merged by name, every other field id kept)."""
    payload = entity_update_payload(full_item)
    overlay = changes.model_dump(by_alias=True, exclude_unset=True)
    field_changes = overlay.pop("fields", None)
    payload.update(overlay)
    payload["fields"] = merge_custom_fields(full_item.get("fields"), field_changes)
    return payload


async def get_entity_or_404(client: HomeboxClient, token: str, entity_id: str, what: str = "Item") -> dict[str, Any]:
    """Fetch a full entity, mapping a Homebox 404 to a companion 404 ("<what> not found").

    ``HomeboxAPIError`` is otherwise handled globally (server/app.py) and returned as a 502
    regardless of Homebox's actual status: right for genuine upstream errors, but a missing
    entity deserves its own 404.
    """
    try:
        return await client.get_item(token, entity_id)
    except HomeboxAPIError as e:
        if e.context.get("status_code") == 404:
            raise HTTPException(status_code=404, detail=f"{what} not found") from e
        raise


async def put_entity(client: HomeboxClient, token: str, entity: dict[str, Any], **changes: Any) -> None:
    """GET-merge-PUT: write ``entity`` (as GET returned it) back with ``changes`` applied."""
    payload = entity_update_payload(entity)
    payload.update(changes)
    await client.update_item(token, entity["id"], payload)


async def put_asset_id(client: HomeboxClient, token: str, entity: dict[str, Any], number: int) -> None:
    """Write ``number`` as the Asset ID of an item or location (0 = none), keeping the rest.

    Set directly as Homebox's printed form: a restored automatic-zone number ("1000-005") is
    not a form request models normalise, and the rule for it is the caller's.
    """
    await put_entity(client, token, entity, assetId=format_asset_id(number))


def require_unchanged(unchanged: bool, detail: str) -> None:
    """An Undo only goes ahead while the entity still carries what the write put there (409)."""
    if not unchanged:
        raise HTTPException(status_code=409, detail=detail)
