"""Live probes for the location service (spec #43, ticket #120), against a real Homebox.

1. Deleting a location that holds a child location and an archived item moves both to the top
   level (Homebox has no guard, so the service's delete guard is needed as written).
2. A GET-merge-PUT rename keeps a location's asset ID, notes and a custom field; a parent-only
   ``PATCH /entities/{id}`` moves it and touches nothing else (``parentId: null`` = top level).

Run with: uv run pytest -m live -s tests/test_location_probe_live.py
"""

from __future__ import annotations

import json
from typing import Any

import pytest

from homebox_companion import HomeboxClient, ItemCreate
from server.services.entity_writes import put_entity

pytestmark = pytest.mark.live


def _parent_id(entity: dict[str, Any]) -> str | None:
    return (entity.get("parent") or {}).get("id")


@pytest.mark.asyncio
async def test_delete_orphans_child_location_and_archived_item(
    homebox_api_url: str, homebox_credentials: tuple[str, str], cleanup_items: list[str], cleanup_locations: list[str]
) -> None:
    async with HomeboxClient(base_url=homebox_api_url) as client:
        token = (await client.login(*homebox_credentials))["token"]
        room = await client.create_location(token, "Probe room")
        cleanup_locations.append(room["id"])
        child = await client.create_location(token, "Probe shelf", parent_id=room["id"])
        cleanup_locations.append(child["id"])
        item = await client.create_item(token, ItemCreate(name="Probe archived", parentId=room["id"]))
        cleanup_items.append(item["id"])
        await put_entity(client, token, await client.get_item(token, item["id"]), archived=True)
        assert _parent_id(await client.get_item(token, child["id"])) == room["id"]
        assert _parent_id(await client.get_item(token, item["id"])) == room["id"]

        await client.delete_location(token, room["id"])

        child_after = await client.get_item(token, child["id"])
        item_after = await client.get_item(token, item["id"])
        print("\nPROBE1 child after delete:", _parent_id(child_after), "| item after delete:", _parent_id(item_after))
        print("PROBE1 item archived after delete:", item_after["archived"])
        assert _parent_id(child_after) is None
        assert _parent_id(item_after) is None


@pytest.mark.asyncio
async def test_merge_rename_keeps_fields_and_parent_only_patch_moves(
    homebox_api_url: str, homebox_credentials: tuple[str, str], cleanup_locations: list[str]
) -> None:
    async with HomeboxClient(base_url=homebox_api_url) as client:
        token = (await client.login(*homebox_credentials))["token"]
        a = await client.create_location(token, "Probe A")
        b = await client.create_location(token, "Probe B")
        cleanup_locations.extend([a["id"], b["id"]])

        full = await client.get_item(token, a["id"])
        await put_entity(
            client,
            token,
            full,
            assetId="000-777",
            notes="Shelf notes",
            fields=[{"type": "text", "name": "Zone", "textValue": "north"}],
        )
        before = await client.get_item(token, a["id"])
        assert before["assetId"] == "000-777"
        assert before["notes"] == "Shelf notes"
        assert [(f["name"], f["textValue"]) for f in before["fields"]] == [("Zone", "north")]

        await put_entity(client, token, before, name="Probe A renamed")
        renamed = await client.get_item(token, a["id"])
        assert renamed["name"] == "Probe A renamed"
        assert renamed["assetId"] == "000-777"
        assert renamed["notes"] == "Shelf notes"
        assert [(f["id"], f["textValue"]) for f in renamed["fields"]] == [(f["id"], "north") for f in before["fields"]]

        async def patch(body: dict[str, Any]) -> Any:
            response = await client.client.patch(
                f"{client.base_url}/entities/{a['id']}",
                headers=client._auth_headers(token, content_type="application/json"),
                json=body,
            )
            print("PROBE2 PATCH", body, "->", response.status_code, json.dumps(response.json())[:300])
            return response

        moved = await patch({"parentId": b["id"]})
        assert moved.status_code == 200
        after = await client.get_item(token, a["id"])
        assert _parent_id(after) == b["id"]
        for key in ("name", "assetId", "notes", "description", "fields"):
            assert after[key] == renamed[key], key

        noop = await patch({"parentId": None})
        after_null = await client.get_item(token, a["id"])
        print("PROBE2 PATCH parentId null ->", noop.status_code, "parent still:", _parent_id(after_null))
        assert _parent_id(after_null) == b["id"]  # null is "not given", not "top level"
        print(
            "PROBE2 PATCH response has full entity:", sorted(moved.json())[:8], "fields:", len(moved.json()["fields"])
        )

        await put_entity(client, token, after_null, parentId=None)
        after_top = await client.get_item(token, a["id"])
        print("PROBE2 PUT parentId null -> parent now:", _parent_id(after_top))
        assert _parent_id(after_top) is None
        for key in ("name", "assetId", "notes", "fields"):
            assert after_top[key] == renamed[key], key
