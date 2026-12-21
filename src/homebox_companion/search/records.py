"""What the search index keeps per item and per location (spec #41, Index: What it holds).

An ``IndexedItem`` is read from a full Homebox item (``GET /entities/{id}``, or a write's
response, which is the same shape). It keeps ids for its location and Tags, never their names:
paths and Tag names are resolved from the index's location tree and tag list when read, so a
rename reaches every item without refetching any.
"""

from __future__ import annotations

from dataclasses import dataclass, replace
from datetime import UTC, datetime
from typing import Any

from ..homebox.payloads import parent_ref

_EPOCH = datetime(1970, 1, 1, tzinfo=UTC)


def field_text(entry: dict[str, Any]) -> str:
    """A custom field's value as text, whatever its type: a number reads "18", a boolean
    "Yes" / "No". The same reading as the item page's (``server/services/item_fields.py``)."""
    match entry.get("type"):
        case "number":
            number = entry.get("numberValue") or 0
            return str(int(number)) if float(number).is_integer() else str(number)
        case "boolean":
            return "Yes" if entry.get("booleanValue") else "No"
        case _:
            return entry.get("textValue") or ""


def parse_time(stamp: str) -> datetime:
    """A Homebox timestamp (RFC 3339, up to nanoseconds) as a datetime; unreadable: the epoch.

    Never order Homebox timestamps as strings: trailing zeros of the fraction are trimmed."""
    try:
        return datetime.fromisoformat(stamp)
    except ValueError:
        return _EPOCH


@dataclass(frozen=True, slots=True)
class IndexedItem:
    """One Homebox item, archived ones included. Text fields are ``""`` when unset."""

    id: str
    name: str
    description: str
    notes: str
    manufacturer: str
    model: str
    serial: str
    asset_id: str
    quantity: int
    archived: bool
    parent_id: str | None
    tag_ids: tuple[str, ...]
    fields: tuple[tuple[str, str], ...]
    """Every custom field as (name, text), in Homebox's order (``Barcode`` and the state fields too)."""
    sold_to: str
    sold_price: float
    image_id: str | None
    """The primary photo's attachment id (Homebox's ``imageId``)."""
    created_at: str
    updated_at: str

    @property
    def gone(self) -> bool:
        """Gone: Homebox's ``archived`` is the truth (spec #40, States in Homebox)."""
        return self.archived

    def field(self, name: str) -> str | None:
        """A custom field's text (trimmed), or ``None`` when missing or blank."""
        for field_name, text in self.fields:
            if field_name == name:
                return text.strip() or None
        return None

    def as_homebox(self) -> dict[str, Any]:
        """The item in Homebox's shape, as far as the index holds it: enough for readers written
        against a full Homebox item, such as the server's ``read_item_state``."""
        return {
            "id": self.id,
            "name": self.name,
            "description": self.description,
            "notes": self.notes,
            "manufacturer": self.manufacturer,
            "modelNumber": self.model,
            "serialNumber": self.serial,
            "assetId": self.asset_id,
            "quantity": self.quantity,
            "archived": self.archived,
            "soldTo": self.sold_to,
            "soldPrice": self.sold_price,
            "fields": [{"name": name, "type": "text", "textValue": text} for name, text in self.fields],
        }


def item_from_homebox(raw: dict[str, Any]) -> IndexedItem:
    """The index's record of a full Homebox item."""
    return IndexedItem(
        id=raw["id"],
        name=raw.get("name") or "",
        description=raw.get("description") or "",
        notes=raw.get("notes") or "",
        manufacturer=raw.get("manufacturer") or "",
        model=raw.get("modelNumber") or "",
        serial=raw.get("serialNumber") or "",
        asset_id=raw.get("assetId") or "",
        quantity=int(raw.get("quantity") or 0),
        archived=bool(raw.get("archived")),
        parent_id=parent_ref(raw).get("id") or None,
        tag_ids=tuple(tag["id"] for tag in raw.get("tags") or [] if tag.get("id")),
        fields=tuple((f.get("name") or "", field_text(f)) for f in raw.get("fields") or []),
        sold_to=raw.get("soldTo") or "",
        sold_price=float(raw.get("soldPrice") or 0),
        image_id=raw.get("imageId") or None,
        created_at=raw.get("createdAt") or "",
        updated_at=raw.get("updatedAt") or "",
    )


def item_from_snapshot(raw: dict[str, Any]) -> IndexedItem:
    """An item as ``dataclasses.asdict`` wrote it into a snapshot (JSON turned tuples into lists)."""
    item = IndexedItem(**raw)
    return replace(
        item,
        tag_ids=tuple(str(tag_id) for tag_id in item.tag_ids),
        fields=tuple((str(name), str(text)) for name, text in item.fields),
    )


@dataclass(frozen=True, slots=True)
class IndexedLocation:
    """One location of the tree: ``parent_id`` ``None`` for a Room."""

    id: str
    name: str
    parent_id: str | None


@dataclass(frozen=True, slots=True)
class LocationEntry:
    """A location as the index answers for it: its path (Rooms first, itself last) and how many
    items are in it, nested ones included, gone ones not."""

    location: IndexedLocation
    path: tuple[IndexedLocation, ...]
    item_count: int


def locations_from_tree(tree: list[dict[str, Any]]) -> dict[str, IndexedLocation]:
    """Every location of Homebox's ``GET /entities/tree`` (nested ``children``), by id."""
    found: dict[str, IndexedLocation] = {}

    def walk(nodes: list[dict[str, Any]], parent_id: str | None) -> None:
        for node in nodes:
            if not node.get("id") or node.get("type", "location") != "location":
                continue
            found[node["id"]] = IndexedLocation(id=node["id"], name=node.get("name") or "", parent_id=parent_id)
            walk(node.get("children") or [], node["id"])

    walk(tree, None)
    return found
