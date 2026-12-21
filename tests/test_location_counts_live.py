"""Probe for spec #43 (ticket #122): the Search index's per-location counts equal a hand count
for one Room with nested and gone items, against a real Homebox container.

The Room (hand count, built in this test): items directly in it: 2 (one with quantity 4: Homebox's
own ``itemCount`` sums quantities, the index counts items); a child location holding 1 item, a
lent item, a gone item and a container item with an item inside it; a grandchild holding 1 item.

Run with: uv run pytest -m live -s tests/test_location_counts_live.py
"""

from __future__ import annotations

import pytest

from homebox_companion import HomeboxClient, ItemCreate
from homebox_companion.homebox.payloads import entity_update_payload
from homebox_companion.search import SearchIndex
from homebox_companion.search.places import place_facts

pytestmark = pytest.mark.live


@pytest.mark.asyncio
async def test_index_counts_match_a_hand_count(
    homebox_api_url: str,
    homebox_credentials: tuple[str, str],
    cleanup_items: list[str],
    cleanup_locations: list[str],
) -> None:
    async with HomeboxClient(base_url=homebox_api_url) as client:
        token = (await client.login(*homebox_credentials))["token"]

        async def place(name: str, parent: str | None = None) -> str:
            made = await client.create_location(token, name, parent_id=parent)
            cleanup_locations.append(made["id"])
            return made["id"]

        async def item(name: str, parent: str, **extra: object) -> str:
            made = await client.create_item(token, ItemCreate(name=name, parentId=parent, **extra))
            cleanup_items.append(made["id"])
            return made["id"]

        room = await place("Probe room 122")
        shelf = await place("Probe shelf 122", room)
        deep = await place("Probe deep 122", shelf)

        await item("Direct one", room)
        await item("Direct many", room, quantity=4)
        await item("On shelf", shelf)
        lent = await item("Lent drill", shelf)
        gone = await item("Gone saw", shelf)
        box = await item("Box", shelf)
        await item("Inside the box", box)
        await item("Deep item", deep)

        payload = entity_update_payload(await client.get_item(token, lent))
        payload["fields"] = [{"type": "text", "name": "Lent to", "textValue": "Jonas"}]
        await client.update_item(token, lent, payload)
        payload = entity_update_payload(await client.get_item(token, gone))
        payload["archived"] = True
        await client.update_item(token, gone, payload)

        index = SearchIndex("probe")
        await index.refresh(client, token)
        facts = place_facts(index)

        # Hand count. Room: 2 direct + shelf's (On shelf, Lent drill, Box, Inside the box) + deep's 1 = 7
        # (the gone saw is left out). Shelf: 4 + 1 = 5. Deep: 1.
        assert (facts[room].nested_count, facts[room].lent_count, facts[room].direct_count) == (7, 1, 2)
        assert (facts[shelf].nested_count, facts[shelf].lent_count, facts[shelf].direct_count) == (5, 1, 3 + 1)
        assert (facts[deep].nested_count, facts[deep].lent_count, facts[deep].direct_count) == (1, 0, 1)
        # Homebox's own count of the Room (``GET /entities`` with isLocation) sums quantities.
        listed = next(loc for loc in await client.list_locations(token) if loc["id"] == room)
        print(f"Homebox itemCount for the Room: {listed.get('itemCount')} (index: {facts[room].nested_count})")
