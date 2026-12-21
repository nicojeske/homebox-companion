"""Tags API routes."""

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException

from homebox_companion import HomeboxClient
from homebox_companion.search import SearchIndex

from ..dependencies import get_client, get_search_index, get_token
from ..schemas.tags import CreateTagRequest, DeletedTag, RenamedTag, RenameTagRequest, TagCarrier, TagCarriers

router = APIRouter()


@router.get("/tags")
async def get_tags(
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
) -> list[dict[str, Any]]:
    """Fetch all available tags.

    Exceptions (HomeboxAuthError, RuntimeError) are handled by
    the centralized domain_error_handler in app.py.
    """
    return await client.list_tags(token)


@router.post("/tags")
async def create_tag(
    body: CreateTagRequest,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
) -> dict[str, Any]:
    """Create a new tag in Homebox."""
    return await client.create_tag(token, name=body.name, description=body.description, color=body.color)


def _carriers(index: SearchIndex, tag_id: str) -> int:
    """Items that carry the Tag itself (Gone ones too), not the ones carrying a child of it."""
    return sum(tag_id in item.tag_ids for item in index.items.values())


@router.get("/tags/{tag_id}/items")
async def items_of_tag(
    tag_id: str,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    index: Annotated[SearchIndex, Depends(get_search_index)],
) -> TagCarriers:
    """The items that carry the Tag itself, Gone ones too (what a Tag merge retags), from the index."""
    index.ensure_fresh(client, token)
    if not any(tag["id"] == tag_id for tag in await client.list_tags(token)):
        raise HTTPException(status_code=404, detail="Tag not found")
    carriers = sorted((i for i in index.items.values() if tag_id in i.tag_ids), key=lambda i: i.name.casefold())
    return TagCarriers(items=[TagCarrier(id=i.id, name=i.name) for i in carriers])


@router.patch("/tags/{tag_id}")
async def rename_tag(
    tag_id: str,
    body: RenameTagRequest,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
) -> RenamedTag:
    """Rename a Tag, keeping its description, colour and parent (Homebox's update is a full replace).
    Refused (409) when another Tag already has the name (case and surrounding space ignored)."""
    name = " ".join(body.name.split())
    if not name:
        raise HTTPException(status_code=422, detail="A Tag needs a name")
    existing = await client.list_tags(token)
    if not any(tag["id"] == tag_id for tag in existing):
        raise HTTPException(status_code=404, detail="Tag not found")
    taken = next(
        (t for t in existing if t["id"] != tag_id and (t.get("name") or "").strip().casefold() == name.casefold()),
        None,
    )
    if taken is not None:
        raise HTTPException(status_code=409, detail=f"There is already a Tag called {taken['name']}")
    current = await client.get_tag(token, tag_id)
    updated = await client.update_tag(
        token,
        tag_id,
        name,
        description=current.get("description") or "",
        color=current.get("color") or "",
        parent_id=current.get("parentId") or None,
    )
    return RenamedTag(id=tag_id, name=updated.get("name", name))


@router.delete("/tags/{tag_id}")
async def delete_tag(
    tag_id: str,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    index: Annotated[SearchIndex, Depends(get_search_index)],
    only_if_unused: bool = False,
) -> DeletedTag:
    """Delete a Tag; Homebox takes it off every item. With ``only_if_unused`` a Tag some item carries
    (Gone ones included, counted from the Search index) is refused with 409 and nothing is written."""
    index.ensure_fresh(client, token)
    if not any(tag["id"] == tag_id for tag in await client.list_tags(token)):
        raise HTTPException(status_code=404, detail="Tag not found")
    carried = _carriers(index, tag_id)
    if only_if_unused and index.status.building:
        raise HTTPException(status_code=409, detail="The search index is still being built, try again in a moment")
    if only_if_unused and carried:
        raise HTTPException(status_code=409, detail=f"The Tag is on {carried} item{'' if carried == 1 else 's'}")
    await client.delete_tag(token, tag_id)
    return DeletedTag(removedFrom=carried)
