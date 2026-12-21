"""Write bodies for Homebox entities (items and locations) that lose nothing the write doesn't name.

Homebox 0.26's ``PUT /entities/{id}`` is a full replace (``UpdateByGroup`` in
``repo_entities.go`` sets every column of ``EntityUpdate`` from the body, deletes custom
fields whose ``id`` is missing, and resets omitted tags, dates and sold fields). So every
write starts from the entity as ``GET /entities/{id}`` returned it, echoes every field of
``EntityUpdate`` back, and changes only what it means to change: GET-merge-PUT.
"""

from __future__ import annotations

from typing import Any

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
