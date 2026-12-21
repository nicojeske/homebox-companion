"""Location API routes."""

import asyncio
from datetime import date
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query

from homebox_companion import HomeboxClient

from ..dependencies import get_client, get_local_date, get_token
from ..schemas.locations import LocationCreate, LocationPatch
from ..services import locations

router = APIRouter()


@router.get("/locations")
async def get_locations(
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    filter_children: bool | None = Query(None),
) -> list[dict[str, Any]]:
    """Fetch all available locations.

    Args:
        filter_children: If true, returns only top-level locations.
    """
    return await client.list_locations(token, filter_children=filter_children)


@router.get("/locations/tree")
async def get_locations_tree(
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
) -> list[dict[str, Any]]:
    """Fetch the full recursive location tree for hierarchical navigation and search.

    Uses the native Homebox tree endpoint which returns all nesting levels,
    ensuring deeply nested locations are visible in search results.
    """
    return await client.get_location_tree(token)


@router.get("/locations/{location_id}")
async def get_location(
    location_id: str,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
) -> dict[str, Any]:
    """Fetch a specific location by ID, with its direct sub-locations as ``children``."""
    location, all_locations = await asyncio.gather(
        client.get_location(token, location_id),
        client.list_locations(token),
    )
    itemcount_lookup = {loc["id"]: loc.get("itemCount", 0) for loc in all_locations}
    location["itemCount"] = itemcount_lookup.get(location_id, location.get("itemCount", 0))
    return location


@router.post("/locations")
async def create_location(
    data: LocationCreate,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
) -> dict[str, Any]:
    """Create a new location, top level or under ``parent_id``."""
    return await locations.create_location(
        client, token, name=data.name, description=data.description, parent_id=data.parent_id
    )


@router.patch("/locations/{location_id}")
async def update_location(
    location_id: str,
    data: LocationPatch,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
) -> dict[str, Any]:
    """Change a location's name, description or parent; whatever is not given stays as it is.

    ``parent_id: null`` moves it to the top level. 409 when the new parent is the location itself
    or anything under it.
    """
    given = data.model_dump(exclude_unset=True)
    changes = {("parentId" if key == "parent_id" else key): value for key, value in given.items()}
    if changes.get("name") is None:
        changes.pop("name", None)
    if changes.get("description") is None:
        changes.pop("description", None)
    return await locations.update_location(client, token, location_id, changes)


@router.delete("/locations/{location_id}", status_code=204)
async def delete_location(
    location_id: str,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    today: Annotated[date, Depends(get_local_date)],
    move_gone_to: Annotated[str | None, Query(description="Move the gone items in it here first")] = None,
) -> None:
    """Delete a location. 409 naming the counts unless it is empty, or holds only gone items and
    ``move_gone_to`` names a location to move them to."""
    await locations.delete_location(client, token, location_id, move_gone_to=move_gone_to, today=today)
