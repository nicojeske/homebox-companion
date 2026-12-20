"""Live probe for Recently added (spec #37, ticket #47): can Homebox sort items by creation date?

Result against Homebox 0.26.1: yes. ``GET /entities?orderBy=createdAt`` returns items
newest-created first. The parameter is undocumented in Homebox's swagger; without it
(or with an unknown value) the list is sorted by name. ``HomeboxClient.list_items``
exposes it as ``order_by``.

Run with: uv run pytest -m live tests/test_recently_added_live.py
"""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime

import pytest

from homebox_companion import HomeboxClient, ItemCreate

pytestmark = pytest.mark.live


@pytest.mark.asyncio
async def test_items_list_sorts_newest_created_first_with_order_by_created_at(
    homebox_api_url: str,
    homebox_credentials: tuple[str, str],
    cleanup_items: list[str],
) -> None:
    async with HomeboxClient(base_url=homebox_api_url) as client:
        username, password = homebox_credentials
        token = (await client.login(username, password))["token"]
        location_id = (await client.list_locations(token))[0]["id"]

        # Created A, then B, then C: name order and creation order disagree on which comes first.
        stamp = datetime.now(UTC).strftime("%H%M%S%f")
        names = [f"Recent probe {letter} {stamp}" for letter in "ABC"]
        for name in names:
            created = await client.create_item(token, ItemCreate(name=name, parentId=location_id))
            cleanup_items.append(created["id"])
            await asyncio.sleep(0.05)

        # Touch the oldest one, so an updatedAt ordering would put it first instead.
        oldest = await client.get_item(token, cleanup_items[0])
        await client.update_item(
            token,
            oldest["id"],
            {"name": oldest["name"], "quantity": 1, "parentId": location_id, "description": "touched"},
        )

        response = await client.list_items(token, order_by="createdAt", page_size=3)
        newest_three = [item["name"] for item in response["items"]]

        assert newest_three == list(reversed(names))
