"""Tags API routes."""

from collections import Counter
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException

from homebox_companion import HomeboxClient
from homebox_companion.search import SearchIndex

from ..dependencies import get_client, get_search_index, get_token
from ..schemas.tags import CreateTagRequest, DeletedTag, RenamedTag, RenameTagRequest, TagCarrier, TagCarriers
from ..services import tags as tag_service

router = APIRouter()


@router.get("/tags")
async def get_tags(
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    index: Annotated[SearchIndex, Depends(get_search_index)],
) -> list[dict[str, Any]]:
    """Fetch all available tags, each with ``itemCount``: the items carrying the Tag itself, Gone
    ones too, from the search index (0 for all of them before its first build).

    Exceptions (HomeboxAuthError, RuntimeError) are handled by
    the centralized domain_error_handler in app.py.
    """
    index.ensure_fresh(client, token)
    tags = await client.list_tags(token)
    counts = Counter(tag_id for item in index.items.values() for tag_id in item.tag_ids)
    return [{**tag, "itemCount": counts[tag["id"]]} for tag in tags]


@router.post("/tags")
async def create_tag(
    body: CreateTagRequest,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
) -> dict[str, Any]:
    """Create a new tag in Homebox."""
    return await client.create_tag(token, name=body.name, description=body.description, color=body.color)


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
    updated = await tag_service.update_tag(client, token, tag_id, name=body.name)
    return RenamedTag(id=tag_id, name=updated.get("name", tag_service.clean_name(body.name)))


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
    removed = await tag_service.delete_tag(client, token, tag_id, index, only_if_unused=only_if_unused)
    return DeletedTag(removedFrom=removed)
