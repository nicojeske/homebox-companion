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
import hashlib
import re
from collections import Counter
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from typing import Any, ClassVar

import numpy as np

from homebox_companion.core.exceptions import HomeboxAPIError
from homebox_companion.homebox.client import HomeboxWrite

MALFORMED_ID = "malformed-"
"""An id with this prefix is not a UUID: Homebox answers 400 to it, not 404."""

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
        self.written: list[str] = []
        """Every write the companion made, as ``"<method> <id>"``."""
        self.write_listener: Any = None
        """Hears every write like the real client's (``HomeboxWrite``); tests set it to the index's."""
        self._clock = 0
        self._created = 0

    # -- arranging -------------------------------------------------------------------------

    def _tick(self) -> str:
        """A fresh, later timestamp, nanosecond-precise with trailing zeros trimmed like Homebox's."""
        self._clock += 1
        moment = datetime(2026, 12, 1, 10, tzinfo=UTC) + timedelta(seconds=self._clock)
        return moment.strftime("%Y-%m-%dT%H:%M:%S") + f".{self._clock * 1000:09d}".rstrip("0") + "Z"

    def add_location(self, location_id: str, name: str, parent: str | None = None, **extra: Any) -> None:
        """``extra``: ``description``, ``assetId``, ``notes``, ``fields`` as Homebox reads them back."""
        self.locations[location_id] = {"id": location_id, "name": name, "parent": parent, **extra}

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

    def _parent(self, parent_id: str | None) -> dict[str, Any] | None:
        """A location, or a container item (``add_item(parent=<item id>)``): Homebox names either."""
        parent = self.locations.get(parent_id or "") or self.items.get(parent_id or "")
        return {"id": parent["id"], "name": parent["name"]} if parent else None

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

    async def list_items(
        self,
        token: str,
        *,
        include_archived: bool = False,
        location_id: str | None = None,
        is_location: bool | None = None,
        page_size: int | None = None,
        **_: Any,
    ) -> dict[str, Any]:
        self.calls["list_items"] += 1
        if is_location:
            entries = [
                {
                    "id": loc["id"],
                    "name": loc["name"],
                    "assetId": loc.get("assetId", ""),
                    "parent": self._parent(loc["parent"]),
                }
                for loc in self.locations.values()
                if location_id is None or loc["parent"] == location_id
            ]
        else:
            entries = [
                self.summary(i)
                for i, item in self.items.items()
                if (include_archived or not item["archived"])
                and (location_id is None or item["parent_id"] == location_id)
            ]
        total = len(entries)
        return {"items": entries[:page_size], "page": -1, "pageSize": -1, "total": total}

    async def find_by_asset_id(self, token: str, asset_id: str) -> list[dict[str, Any]]:
        """``GET /assets/{id}``: every item and location holding it, archived ones too."""
        found = [
            {"id": i, "name": item["name"], "assetId": item["assetId"], "entityType": {"isLocation": False}}
            for i, item in self.items.items()
            if item["assetId"] == asset_id
        ]
        found += [
            {"id": i, "name": loc["name"], "assetId": loc.get("assetId", ""), "entityType": {"isLocation": True}}
            for i, loc in self.locations.items()
            if loc.get("assetId", "") == asset_id
        ]
        return found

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
            full = {
                "description": "",
                "assetId": "",
                "notes": "",
                "fields": [],
                "tags": [],
                **{k: copy.deepcopy(v) for k, v in location.items() if k != "parent"},
                "entityType": {"id": "type-location", "isLocation": True},
            }
            if parent := self._parent(location["parent"]):
                full["parent"] = parent
            return full
        if item_id.startswith(MALFORMED_ID):
            raise HomeboxAPIError(message="Get item failed with 400", context={"status_code": 400})
        if item_id not in self.items:
            raise HomeboxAPIError(message="Get item failed with 404", context={"status_code": 404})
        return self.full(item_id)

    async def update_item(self, token: str, item_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        """``PUT /entities/{id}``: a full replace, so what the body leaves out is reset."""
        self.written.append(f"update_item {item_id}")
        if item_id in self.locations:
            location = self.locations[item_id]
            location.update(
                name=payload["name"],
                parent=payload.get("parentId"),
                description=payload.get("description", ""),
                assetId=payload.get("assetId", ""),
                notes=payload.get("notes", ""),
                fields=copy.deepcopy(payload.get("fields", [])),
            )
            updated = self._fetch(item_id)
        else:
            item = self.items[item_id]
            plain = {
                k: v for k, v in payload.items() if k not in ("id", "parentId", "tagIds", "entityTypeId", "fields")
            }
            item.update(plain, parent_id=payload.get("parentId"), fields=copy.deepcopy(payload.get("fields", [])))
            item["updatedAt"] = self._tick()
            updated = self.full(item_id)
        await self._heard(token, HomeboxWrite("item", item_id, updated))
        return updated

    async def create_location(
        self, token: str, name: str, description: str = "", parent_id: str | None = None
    ) -> dict[str, Any]:
        self._created += 1
        location_id = f"new-loc-{self._created}"
        self.written.append(f"create_location {location_id}")
        self.add_location(location_id, name, parent_id, description=description)
        created = self._fetch(location_id)
        await self._heard(token, HomeboxWrite("location", location_id, created))
        return created

    async def delete_location(self, token: str, location_id: str) -> None:
        """Homebox's delete has no guard: what was inside goes to the top level."""
        self.written.append(f"delete_location {location_id}")
        for location in self.locations.values():
            if location["parent"] == location_id:
                location["parent"] = None
        for item in self.items.values():
            if item["parent_id"] == location_id:
                item["parent_id"] = None
        del self.locations[location_id]
        await self._heard(token, HomeboxWrite("location", location_id))

    async def _heard(self, token: str, write: HomeboxWrite) -> None:
        if self.write_listener:
            await self.write_listener(token, write)

    async def list_tags(self, token: str) -> list[dict[str, Any]]:
        self.calls["list_tags"] += 1
        return [{"id": tag_id, "name": name} for tag_id, name in self.tags.items()]

    async def get_tag(self, token: str, tag_id: str) -> dict[str, Any]:
        self.calls["get_tag"] += 1
        if tag_id not in self.tags:
            raise HomeboxAPIError("Fetch tag failed", context={"status_code": 404})
        return {"id": tag_id, "name": self.tags[tag_id], "description": "", "color": "", "parentId": None}

    async def update_tag(
        self, token: str, tag_id: str, name: str, description: str = "", color: str = "", parent_id: str | None = None
    ) -> dict[str, Any]:
        self.written.append(f"update_tag {tag_id}")
        self.tags[tag_id] = name
        await self._heard(token, HomeboxWrite("tag", tag_id))
        return {"id": tag_id, "name": name}

    async def delete_tag(self, token: str, tag_id: str) -> None:
        """Like Homebox: never refuses, takes the Tag off every item, items' ``updatedAt`` stays."""
        self.written.append(f"delete_tag {tag_id}")
        self.tags.pop(tag_id, None)
        for item in self.items.values():
            item["tag_ids"] = [t for t in item["tag_ids"] if t != tag_id]
        await self._heard(token, HomeboxWrite("tag", tag_id))

    async def get_location(self, token: str, location_id: str) -> dict[str, Any]:
        """A location as ``GET /entities/{id}`` reads it; 404 for an unknown id (or an item's)."""
        self.calls["get_location"] += 1
        if location_id.startswith(MALFORMED_ID):
            raise HomeboxAPIError("Fetch location failed", context={"status_code": 400})
        location = self.locations.get(location_id)
        if location is None:
            raise HomeboxAPIError("Fetch location failed", context={"status_code": 404})
        return {"id": location_id, "name": location["name"], "description": location.get("description", "")}

    async def list_locations(self, token: str, **_: Any) -> list[dict[str, Any]]:
        """``GET /locations``: every location, flat."""
        return [{"id": i, "name": loc["name"], "itemCount": 0} for i, loc in self.locations.items()]

    async def get_location_tree(self, token: str) -> list[dict[str, Any]]:
        self.calls["get_location_tree"] += 1

        def node(location: dict[str, Any]) -> dict[str, Any]:
            children = [node(c) for c in self.locations.values() if c["parent"] == location["id"]]
            return {"id": location["id"], "name": location["name"], "type": "location", "children": children}

        return [node(location) for location in self.locations.values() if location["parent"] is None]


class FakeEmbedder:
    """A fast stand-in for ``Embedder`` (spec #41, Maybe you meant): words that mean the same
    across languages share an axis (``CONCEPTS``), every other word gets an axis of its own, and a
    vector is the normalised sum of its words' axes. So "Wasserkocher" scores 1/sqrt(3) ≈ 0.58
    against "Electric kettle · Kitchen" (above the 0.45 floor) and 0 against a drill.

    ``embedded`` lists every text embedded with ``embed_texts`` (queries not included);
    ``available=False`` makes it behave like a turned-off embedder."""

    CONCEPTS: ClassVar[dict[str, int]] = {
        "kettle": 0,
        "wasserkocher": 0,
        "drill": 1,
        "bohrmaschine": 1,
        "akkuschrauber": 1,
        "saw": 2,
        "säge": 2,
    }
    dimension = 64

    def __init__(self, *, model_id: str = "fake-model@1", available: bool = True) -> None:
        self.model_id = model_id
        self.available = available
        self.reason = None if available else "Turned off by HBC_SEARCH_SEMANTIC=false."
        self.embedded: list[str] = []

    def _vector(self, text: str) -> np.ndarray:
        vector = np.zeros(self.dimension, dtype=np.float32)
        for word in re.findall(r"\w+", text.casefold()):
            axis = self.CONCEPTS.get(word)
            if axis is None:
                axis = 8 + int(hashlib.sha1(word.encode()).hexdigest(), 16) % (self.dimension - 8)
            vector[axis] += 1.0
        norm = np.linalg.norm(vector)
        return vector / norm if norm else vector

    def embed_texts(self, texts: Sequence[str]) -> np.ndarray:
        if not self.available:
            raise RuntimeError(self.reason)
        self.embedded.extend(texts)
        return np.stack([self._vector(text) for text in texts]) if texts else np.zeros((0, self.dimension))

    def embed_query(self, text: str) -> np.ndarray:
        if not self.available:
            raise RuntimeError(self.reason)
        return self._vector(text)
