"""Location API routes."""

import asyncio
from collections import Counter
from dataclasses import asdict
from datetime import date
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query

from homebox_companion import HomeboxClient
from homebox_companion.core.exceptions import HomeboxAPIError
from homebox_companion.search import SearchIndex
from homebox_companion.search.places import place_facts

from ..dependencies import get_catch_all, get_cleanup, get_client, get_local_date, get_search_index, get_token
from ..schemas.items import ItemPathSegment, ItemTagRef
from ..schemas.location_overview import LocationOverviewEntry, LocationOverviewResponse, LocationPhoto
from ..schemas.location_page import (
    LocationPageCounts,
    LocationPageHead,
    LocationPageItem,
    LocationPageResponse,
    LocationPageTile,
)
from ..schemas.locations import LocationCreate, LocationPatch
from ..schemas.search import SearchIndexStatus
from ..services import locations
from ..services.catch_all import CatchAllLocations, flagged_in
from ..services.cleanup import Cleanup
from ..services.entity_writes import is_missing
from ..services.item_state import read_item_state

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


@router.get("/locations/overview")
async def get_locations_overview(
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    index: Annotated[SearchIndex, Depends(get_search_index)],
    store: Annotated[CatchAllLocations, Depends(get_catch_all)],
) -> LocationOverviewResponse:
    """Every location with the facts the Locations screen shows, from the Search index (the index
    refreshes in the background when stale and answers from what it holds). Declared before
    ``/locations/{location_id}``, which would take "overview" for an id."""
    index.ensure_fresh(client, token)
    flagged = await flagged_in(store, index)
    entries = [
        LocationOverviewEntry(
            id=facts.location.id,
            name=facts.location.name,
            parentId=facts.location.parent_id,
            path=[ItemPathSegment(id=seg.id, name=seg.name) for seg in facts.path],
            itemCount=facts.nested_count,
            lentCount=facts.lent_count,
            directCount=facts.direct_count,
            catchAll=facts.catch_all,
            photos=[LocationPhoto(itemId=p.item_id, imageId=p.image_id) for p in facts.photos]
            if facts.location.parent_id is None
            else [],
        )
        for facts in place_facts(index, flagged).values()
    ]
    entries.sort(key=lambda entry: entry.name.casefold())
    return LocationOverviewResponse(locations=entries, status=SearchIndexStatus.model_validate(asdict(index.status)))


@router.get("/locations/{location_id}/page")
async def get_location_page(
    location_id: str,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    index: Annotated[SearchIndex, Depends(get_search_index)],
    today: Annotated[date, Depends(get_local_date)],
    store: Annotated[CatchAllLocations, Depends(get_catch_all)],
    cleanup: Annotated[Cleanup, Depends(get_cleanup)],
    include_sub: bool = Query(False, description="Also list the items in sub-locations"),
    show_gone: bool = Query(False, description="Also list the gone items"),
) -> LocationPageResponse:
    """One location for its page: path, description, counts over everything inside, the sub-location
    tiles and the items A-Z, from the Search index (one Homebox read, for the description). 404 for an
    unknown id, an item's included."""
    index.ensure_fresh(client, token)
    try:
        raw = await client.get_location(token, location_id)
    except HomeboxAPIError as error:
        if is_missing(error):
            raise HTTPException(status_code=404, detail="Location not found") from error
        raise
    facts = place_facts(index, await flagged_in(store, index))
    here = facts.get(location_id)
    if here is None and not index.status.building:
        raise HTTPException(status_code=404, detail="Location not found")  # an item, or gone from the index
    problem_rows = await cleanup.item_rows(index, location_id)
    problems_of = Counter(row.item_id for row in problem_rows)
    to_fix_inside = Counter(place for row in problem_rows for place in row.inside)
    path = [ItemPathSegment(id=seg.id, name=seg.name) for seg in here.path] if here else []
    tiles = sorted(
        (f for f in facts.values() if f.location.parent_id == location_id), key=lambda f: f.location.name.casefold()
    )
    rows: list[tuple[str, LocationPageItem]] = []
    for item in index.items.values():
        if item.gone and not show_gone:
            continue
        in_location = index.location_of(item)
        below = index.location_path(in_location)
        if in_location != location_id and not (include_sub and any(seg.id == location_id for seg in below)):
            continue
        sub = None
        if in_location != location_id:
            nearest = next(seg for seg in below if seg.parent_id == location_id) if below else None
            sub = ItemPathSegment(id=nearest.id, name=nearest.name) if nearest else None
        rows.append(
            (
                item.name.casefold(),
                LocationPageItem(
                    id=item.id,
                    name=item.name,
                    imageId=item.image_id,
                    assetId=item.asset_id or None,
                    state=read_item_state(item.as_homebox(), today),
                    subLocation=sub,
                    tags=[ItemTagRef(id=tag_id, name=name) for tag_id, name in index.tag_refs(item)],
                    locationId=in_location,
                    parentId=item.parent_id,
                    problems=problems_of[item.id],
                ),
            )
        )
    rows.sort(key=lambda row: row[0])
    return LocationPageResponse(
        location=LocationPageHead(
            id=location_id,
            name=here.location.name if here else raw.get("name") or "",
            description=raw.get("description") or "",
            path=path or [ItemPathSegment(id=location_id, name=raw.get("name") or "")],
            catchAll=here.catch_all if here else False,
        ),
        counts=LocationPageCounts(
            items=here.nested_count if here else 0,
            lent=here.lent_count if here else 0,
            gone=here.gone_count if here else 0,
            toFix=len(problem_rows),
        ),
        subLocations=[
            LocationPageTile(
                id=f.location.id,
                name=f.location.name,
                nestedCount=f.nested_count,
                toFix=to_fix_inside[f.location.id],
                catchAll=f.catch_all,
                photos=[LocationPhoto(itemId=p.item_id, imageId=p.image_id) for p in f.photos],
            )
            for f in tiles
        ],
        items=[item for _, item in rows],
        status=SearchIndexStatus.model_validate(asdict(index.status)),
    )


@router.get("/locations/{location_id}")
async def get_location(
    location_id: str,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
) -> dict[str, Any]:
    """Fetch a specific location by ID, with its direct sub-locations as ``children``."""
    try:
        location, all_locations = await asyncio.gather(
            client.get_location(token, location_id),
            client.list_locations(token),
        )
    except HomeboxAPIError as error:
        if is_missing(error):
            raise HTTPException(status_code=404, detail="Location not found") from error
        raise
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
    store: Annotated[CatchAllLocations, Depends(get_catch_all)],
) -> dict[str, Any]:
    """Change a location's name, description or parent; whatever is not given stays as it is.

    ``parent_id: null`` moves it to the top level. 409 when the new parent is the location itself
    or anything under it. ``catch_all`` flags or unflags the Catch-all location.
    """
    given = data.model_dump(exclude_unset=True)
    flag = given.pop("catch_all", None)
    changes = {("parentId" if key == "parent_id" else key): value for key, value in given.items()}
    if changes.get("name") is None:
        changes.pop("name", None)
    if changes.get("description") is None:
        changes.pop("description", None)
    if changes or flag is None:
        saved = await locations.update_location(client, token, location_id, changes)
        if flag is not None:
            await locations.set_catch_all(client, token, store, location_id, flag)
        return saved
    return await locations.set_catch_all(client, token, store, location_id, flag)


@router.delete("/locations/{location_id}", status_code=204)
async def delete_location(
    location_id: str,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    today: Annotated[date, Depends(get_local_date)],
    store: Annotated[CatchAllLocations, Depends(get_catch_all)],
    move_gone_to: Annotated[str | None, Query(description="Move the gone items in it here first")] = None,
) -> None:
    """Delete a location. 409 naming the counts unless it is empty, or holds only gone items and
    ``move_gone_to`` names a location to move them to."""
    await locations.delete_location(client, token, location_id, move_gone_to=move_gone_to, today=today, catch_all=store)
