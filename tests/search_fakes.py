"""A fake Homebox for search index tests (spec #41): a group's items, locations and Tags in
memory, answering the reads the index makes in Homebox 0.26.1's shapes, and counting them.

Shapes follow ``docs/homebox-api.md`` (summaries carry ``imageId`` when there is a primary photo
and no custom fields, notes, manufacturer, model or serial; ``updatedAt`` moves on every PUT but
not on photo changes) and a recorded ``GET /entities/tree`` (nested ``children``, ``type``).

Build an index from it::

    homebox = FakeHomebox()
    homebox.add_location("loc-garage", "Garage")
    homebox.add_item("drill", "Cordless drill", parent="loc-garage")
    index = SearchIndex("group-1")
    await index.refresh(homebox, "token")
    search(index, SearchQuery())
"""

from __future__ import annotations

import copy
from collections import Counter
from datetime import UTC, datetime, timedelta
from typing import Any

from homebox_companion.core.exceptions import HomeboxAPIError

_SUMMARY_KEYS = ("id", "assetId", "name", "description", "quantity", "archived", "createdAt", "updatedAt", "imageId")


class FakeHomebox:
    """One Homebox group. ``calls`` counts each read by method name; ``fetched`` lists the ids
    of every full item fetch (``get_item_paced`` and ``get_item``)."""

    def __init__(self) -> None:
        self.items: dict[str, dict[str, Any]] = {}
        self.locations: dict[str, dict[str, Any]] = {}
        self.tags: dict[str, str] = {}
        self.calls: Counter[str] = Counter()
        self.fetched: list[str] = []
        self._clock = 0

    # -- arranging -------------------------------------------------------------------------

    def _tick(self) -> str:
        """A fresh, later timestamp, nanosecond-precise with trailing zeros trimmed like Homebox's."""
        self._clock += 1
        moment = datetime(2026, 12, 1, 10, tzinfo=UTC) + timedelta(seconds=self._clock)
        return moment.strftime("%Y-%m-%dT%H:%M:%S") + f".{self._clock * 1000:09d}".rstrip("0") + "Z"

    def add_location(self, location_id: str, name: str, parent: str | None = None) -> None:
        self.locations[location_id] = {"id": location_id, "name": name, "parent": parent}

    def add_tag(self, tag_id: str, name: str) -> None:
        self.tags[tag_id] = name

    def add_item(
        self,
        item_id: str,
        name: str,
        *,
        parent: str | None = None,
        tags: tuple[str, ...] = (),
        archived: bool = False,
        fields: dict[str, str] | None = None,
        image_id: str | None = None,
        **extra: Any,
    ) -> dict[str, Any]:
        stamp = self._tick()
        item: dict[str, Any] = {
            "id": item_id,
            "name": name,
            "description": "",
            "assetId": "",
            "quantity": 1,
            "archived": archived,
            "notes": "",
            "manufacturer": "",
            "modelNumber": "",
            "serialNumber": "",
            "soldTo": "",
            "soldPrice": 0,
            "createdAt": stamp,
            "updatedAt": stamp,
            "parent_id": parent,
            "tag_ids": list(tags),
            "fields": [
                {"id": f"f-{item_id}-{n}", "type": "text", "name": n, "textValue": v, "numberValue": 0}
                for n, v in (fields or {}).items()
            ],
            "entityType": {"isLocation": False},
            **extra,
        }
        if image_id:
            item["imageId"] = image_id
        self.items[item_id] = item
        return self.full(item_id)

    def edit(self, item_id: str, **changes: Any) -> dict[str, Any]:
        """A PUT made outside the companion: ``updatedAt`` moves."""
        self.items[item_id].update(changes, updatedAt=self._tick())
        return self.full(item_id)

    def set_photo(self, item_id: str, image_id: str | None) -> None:
        """A photo change: ``imageId`` follows the primary photo, ``updatedAt`` stays."""
        if image_id:
            self.items[item_id]["imageId"] = image_id
        else:
            self.items[item_id].pop("imageId", None)

    def rename_location(self, location_id: str, name: str) -> None:
        self.locations[location_id]["name"] = name

    # -- Homebox's answers -------------------------------------------------------------------

    def _parent(self, location_id: str | None) -> dict[str, Any] | None:
        location = self.locations.get(location_id or "")
        return {"id": location["id"], "name": location["name"]} if location else None

    def full(self, item_id: str) -> dict[str, Any]:
        """The item as ``GET /entities/{id}`` (and a write's response) returns it."""
        item = copy.deepcopy(self.items[item_id])
        parent = self._parent(item.pop("parent_id"))
        if parent:
            item["parent"] = parent
        item["tags"] = [{"id": tag_id, "name": self.tags.get(tag_id, "")} for tag_id in item.pop("tag_ids")]
        item["attachments"] = []
        return item

    def summary(self, item_id: str) -> dict[str, Any]:
        full = self.full(item_id)
        entry = {key: full[key] for key in _SUMMARY_KEYS if key in full}
        entry.update(parent=full.get("parent"), tags=full["tags"])
        return entry

    async def current_group_id(self, token: str) -> str:
        return "group-1"

    async def list_items(self, token: str, *, include_archived: bool = False, **_: Any) -> dict[str, Any]:
        self.calls["list_items"] += 1
        entries = [self.summary(i) for i, item in self.items.items() if include_archived or not item["archived"]]
        return {"items": entries, "page": -1, "pageSize": -1, "total": len(entries)}

    async def get_item(self, token: str, item_id: str) -> dict[str, Any]:
        self.calls["get_item"] += 1
        return self._fetch(item_id)

    async def get_item_paced(self, token: str, item_id: str) -> dict[str, Any]:
        self.calls["get_item_paced"] += 1
        return self._fetch(item_id)

    def _fetch(self, item_id: str) -> dict[str, Any]:
        self.fetched.append(item_id)
        if item_id in self.locations:
            location = self.locations[item_id]
            return {"id": item_id, "name": location["name"], "entityType": {"isLocation": True}}
        if item_id not in self.items:
            raise HomeboxAPIError(message="Get item failed with 404", context={"status_code": 404})
        return self.full(item_id)

    async def list_tags(self, token: str) -> list[dict[str, Any]]:
        self.calls["list_tags"] += 1
        return [{"id": tag_id, "name": name} for tag_id, name in self.tags.items()]

    async def get_location_tree(self, token: str) -> list[dict[str, Any]]:
        self.calls["get_location_tree"] += 1

        def node(location: dict[str, Any]) -> dict[str, Any]:
            children = [node(c) for c in self.locations.values() if c["parent"] == location["id"]]
            return {"id": location["id"], "name": location["name"], "type": "location", "children": children}

        return [node(location) for location in self.locations.values() if location["parent"] is None]
