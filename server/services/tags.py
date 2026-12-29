"""The Tag service: the only writer of Tag renames and deletes, behind ``PATCH``/``DELETE /api/tags``
and the chat tools (through ``tag_tools.TagTools``).

Homebox's tag update is a full replace, so a rename reads the Tag first and sends back what it had.
A refusal is an ``HTTPException`` (404 / 409 / 422) with its reason in words.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from fastapi import HTTPException

from homebox_companion.core.messages import short_name

if TYPE_CHECKING:
    from homebox_companion import HomeboxClient
    from homebox_companion.search import SearchIndex


def clean_name(name: str) -> str:
    """A Tag name with its inner and surrounding space collapsed."""
    return " ".join(name.split())


def carriers(index: SearchIndex, tag_id: str) -> int:
    """Items that carry the Tag itself (Gone ones too), not the ones carrying a child of it."""
    return sum(tag_id in item.tag_ids for item in index.items.values())


async def update_tag(
    client: HomeboxClient,
    token: str,
    tag_id: str,
    *,
    name: str | None = None,
    description: str | None = None,
    color: str | None = None,
) -> dict[str, Any]:
    """Change a Tag's name, description or colour, keeping the rest and its parent. A name another
    Tag has (case and surrounding space ignored) is refused with 409."""
    existing = await client.list_tags(token)
    if not any(tag["id"] == tag_id for tag in existing):
        raise HTTPException(status_code=404, detail="Tag not found")
    if name is not None:
        name = clean_name(name)
        if not name:
            raise HTTPException(status_code=422, detail="A Tag needs a name")
        taken = next(
            (
                t
                for t in existing
                if t["id"] != tag_id and clean_name(t.get("name") or "").casefold() == name.casefold()
            ),
            None,
        )
        if taken is not None:
            raise HTTPException(status_code=409, detail=f"There is already a Tag called {short_name(taken['name'])}")
    current = await client.get_tag(token, tag_id)
    return await client.update_tag(
        token,
        tag_id,
        name if name is not None else current.get("name") or "",
        description=description if description is not None else current.get("description") or "",
        color=color if color is not None else current.get("color") or "",
        parent_id=current.get("parentId") or None,
    )


async def delete_tag(
    client: HomeboxClient, token: str, tag_id: str, index: SearchIndex | None = None, *, only_if_unused: bool = False
) -> int:
    """Delete a Tag (Homebox takes it off every item); returns how many items carried it. With
    ``only_if_unused`` a Tag some item carries is refused with 409 and nothing is written."""
    if index is not None:
        index.ensure_fresh(client, token)
    if not any(tag["id"] == tag_id for tag in await client.list_tags(token)):
        raise HTTPException(status_code=404, detail="Tag not found")
    carried = carriers(index, tag_id) if index is not None else 0
    if only_if_unused:
        if index is None or index.status.building:
            raise HTTPException(status_code=409, detail="The search index is still being built, try again in a moment")
        if carried:
            raise HTTPException(status_code=409, detail=f"The Tag is on {carried} item{'' if carried == 1 else 's'}")
    await client.delete_tag(token, tag_id)
    return carried
