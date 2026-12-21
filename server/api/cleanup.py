"""Cleanup (spec #45, ticket #147): ``/api/cleanup``, the group's Data-quality problems.

Answered from the requesting group's search index (a stale index starts a refresh in the
background) by the problems service, ``server.services.cleanup``. Static ``/cleanup/...`` paths only:
a new kind is a query value, not a parametrised path before these.
"""

from __future__ import annotations

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query

from homebox_companion import HomeboxClient
from homebox_companion.search import SearchIndex
from server.services.asset_id_reader import AssetIdReader
from server.services.cleanup import Cleanup, Group, Member, ProblemRow
from server.services.duplicate_keep import keep_duplicates
from server.services.item_problems import ItemProblem
from server.services.messy_tags import TagGroup
from server.services.shared_asset_id_writes import clear_holders, restore

from ..dependencies import (
    get_asset_id_reader,
    get_cleanup,
    get_client,
    get_local_date,
    get_search_index,
    get_token,
)
from ..schemas.cleanup import (
    CleanupOverview,
    ClearedHolder,
    DismissalCount,
    DismissalList,
    DismissalModel,
    DismissalNames,
    GroupKind,
    GroupList,
    GroupModel,
    KeepRequest,
    KeepResponse,
    MemberModel,
    PlaceModel,
    ProblemRowModel,
    ProblemRows,
    RoomCountModel,
    RoomRef,
    SharedAssetIdRequest,
    SharedAssetIdRestore,
    SharedAssetIdResult,
    TagMemberModel,
)

router = APIRouter()

Scope = Annotated[str | None, Query(alias="in", description="Only what is inside this location, nested.")]


async def _fresh(
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    index: Annotated[SearchIndex, Depends(get_search_index)],
) -> SearchIndex:
    index.ensure_fresh(client, token)
    return index


def _check_scope(index: SearchIndex, scope: str | None) -> None:
    if scope and not index.status.building and scope not in index.locations:
        raise HTTPException(status_code=404, detail="Location not found")


def _row(row: ProblemRow) -> ProblemRowModel:
    return ProblemRowModel(
        kind=row.kind,
        itemId=row.item_id,
        name=row.name,
        imageId=row.image_id,
        assetId=row.asset_id,
        path=list(row.path),
        room=RoomRef(id=row.room_id, name=row.room_name or "") if row.room_id else None,
        reason=row.reason,
        reasonKind=row.reason_kind,
        sharedWith=row.shared_with,
    )


@router.get("/cleanup")
async def cleanup_overview(
    index: Annotated[SearchIndex, Depends(_fresh)],
    cleanup: Annotated[Cleanup, Depends(get_cleanup)],
    scope: Scope = None,
) -> CleanupOverview:
    """Counts per kind and per Room, and the dismissed count; ``in`` scopes counts to a location."""
    _check_scope(index, scope)
    overview = await cleanup.overview(index, scope)
    return CleanupOverview(
        counts=overview.counts,
        total=sum(overview.counts.values()),
        rooms={
            kind: [RoomCountModel(id=r.id, name=r.name, count=r.count) for r in rooms]
            for kind, rooms in overview.rooms.items()
        },
        dismissed=overview.dismissed,
        building=overview.building,
    )


@router.get("/cleanup/items")
async def cleanup_items(
    kind: ItemProblem,
    index: Annotated[SearchIndex, Depends(_fresh)],
    cleanup: Annotated[Cleanup, Depends(get_cleanup)],
    room: str | None = None,
    scope: Scope = None,
) -> ProblemRows:
    """The open rows of one item kind, optionally of one Room (``room``: its id, or ``none``)."""
    _check_scope(index, scope)
    return ProblemRows(rows=[_row(row) for row in await cleanup.rows(index, kind, room=room, scope=scope)])


def _member(member: Member) -> MemberModel:
    return MemberModel(
        itemId=member.item_id,
        name=member.name,
        imageId=member.image_id,
        assetId=member.asset_id,
        path=list(member.path),
        room=RoomRef(id=member.room_id, name=member.room_name or "") if member.room_id else None,
        isLocation=member.is_location,
        gone=member.gone,
    )


def _group(group: Group | TagGroup) -> GroupModel:
    if isinstance(group, TagGroup):
        return GroupModel(
            kind=group.kind,
            id=group.id,
            members=[],
            reasons=list(group.reasons),
            tags=[TagMemberModel(tagId=t.tag_id, name=t.name, itemCount=t.item_count) for t in group.members],
        )
    return GroupModel(
        kind=group.kind,
        id=group.id,
        members=[_member(member) for member in group.members],
        reasons=list(group.reasons),
        places=[
            PlaceModel(
                id=p.id,
                name=p.name,
                path=list(p.path),
                itemCount=p.item_count,
                goneCount=p.gone_count,
                subCount=p.sub_count,
            )
            for p in group.places
        ],
    )


@router.get("/cleanup/groups")
async def cleanup_groups(
    kind: GroupKind,
    index: Annotated[SearchIndex, Depends(_fresh)],
    cleanup: Annotated[Cleanup, Depends(get_cleanup)],
    scope: Scope = None,
) -> GroupList:
    """A desk kind's open groups with their members; under ``in`` those with a member inside."""
    _check_scope(index, scope)
    return GroupList(groups=[_group(group) for group in await cleanup.groups(index, kind, scope=scope)])


@router.post("/cleanup/shared-asset-id")
async def fix_shared_asset_id(
    body: SharedAssetIdRequest,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    reader: Annotated[AssetIdReader, Depends(get_asset_id_reader)],
) -> SharedAssetIdResult:
    """Tag is on this one (``carrierId``) or On none of them (none): clear the other holders' asset
    IDs, items and locations alike. ``cleared`` is what Undo posts to ``.../restore``."""
    cleared = await clear_holders(client, reader, token, body.assetId, body.carrierId)
    return SharedAssetIdResult(
        assetId=body.assetId,
        cleared=[
            ClearedHolder(id=c.holder.id, name=c.holder.name, isLocation=c.holder.is_location, assetId=c.number)
            for c in cleared
        ],
    )


@router.post("/cleanup/shared-asset-id/restore")
async def restore_shared_asset_id(
    body: SharedAssetIdRestore,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
) -> dict[str, str]:
    """Undo: put the numbers back on what the fix cleared (409, nothing written, if one has a number again)."""
    await restore(client, token, [(entry.id, entry.assetId) for entry in body.restore])
    return {"message": "Shared asset ID fix undone"}


@router.get("/cleanup/dismissals")
async def list_dismissals(
    index: Annotated[SearchIndex, Depends(_fresh)], cleanup: Annotated[Cleanup, Depends(get_cleanup)]
) -> DismissalNames:
    """Every dismissal in effect, with the names of what they are about."""
    entries = await cleanup.dismissed(index)
    names: dict[str, str] = {}
    for entry in entries:
        for subject in entry.subject:
            found = index.items.get(subject) or index.locations.get(subject)
            name = found.name if found else index.tags.get(subject)
            if name is not None:
                names[subject] = name
    return DismissalNames(dismissals=[DismissalModel.of(entry) for entry in entries], names=names)


@router.post("/cleanup/dismissals")
async def dismiss(
    body: DismissalList,
    index: Annotated[SearchIndex, Depends(_fresh)],
    cleanup: Annotated[Cleanup, Depends(get_cleanup)],
) -> DismissalCount:
    """Dismiss every listed problem at once (all or none: a malformed one is a 422)."""
    await cleanup.dismiss(index, [entry.to_entry() for entry in body.dismissals])
    return DismissalCount(count=len(await cleanup.dismissed(index)))


@router.delete("/cleanup/dismissals")
async def restore_dismissals(
    body: DismissalList,
    index: Annotated[SearchIndex, Depends(_fresh)],
    cleanup: Annotated[Cleanup, Depends(get_cleanup)],
) -> DismissalCount:
    """Restore (forget the dismissal of) every listed problem at once: the Undo of a dismiss."""
    await cleanup.restore(index, [entry.to_entry() for entry in body.dismissals])
    return DismissalCount(count=len(await cleanup.dismissed(index)))


@router.post("/cleanup/duplicates/keep")
async def keep_duplicate(
    body: KeepRequest,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    today: Annotated[date, Depends(get_local_date)],
) -> KeepResponse:
    """Keep one item of a Likely duplicate group and delete the others (no Undo).

    Runs copy attachments, clear asset IDs, write the kept item, delete: deletes last, only when
    every step before succeeded. Always answers 200 with each step's result; Retry sends the steps
    that are done (and the attachments copied) back. The search index follows the writes.
    """
    return await keep_duplicates(client, token, body, today=today)
