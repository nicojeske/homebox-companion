"""One Homebox group's search index (ADR 0001; spec #41, Index): its items, locations and Tags,
how it is refreshed from Homebox, and how a companion write updates it at once.

**Refresh** (the first build is a refresh of an empty index): one ``GET /entities`` request for
every item summary (archived included, no paging, so a rename mid-listing skips nothing), the
tag list and the location tree, then a full ``GET /entities/{id}`` (through the client's read
limiter) only for items that are new or whose ``updatedAt`` or ``imageId`` differs from the
index (``imageId`` because photo changes don't move ``updatedAt``, see docs/homebox-api.md).
Items gone from Homebox are dropped. Newest items are fetched first, and each one is searchable
as soon as it arrives, so a first build answers from what is indexed so far. Concurrent refreshes
merge into the running one.

**Write-through** (``apply``): every companion write reaches the index through the client's write
listener (``HomeboxClient.write_listener``, wired in ``SearchIndexes``) with the write's response,
the full entity, and updates that one item without waiting for a refresh. A refresh running at
the time leaves the items written meanwhile as the write left them.

**Vectors** (Maybe you meant, ADR 0003): once the text index is complete, each item whose
embedding text (``vectors.embedding_text``) changed gets a new vector from the embedder, in a
thread, after a refresh and after a write. A first build therefore answers text searches before
any vector exists. Vectors made by another model are all made again.
"""

from __future__ import annotations

import asyncio
import time
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import asdict, dataclass, replace
from datetime import UTC, datetime
from pathlib import Path
from typing import TYPE_CHECKING, Any, Protocol

from loguru import logger

from ..core.exceptions import HomeboxAPIError
from .matching import Corpus
from .records import (
    IndexedItem,
    IndexedLocation,
    LocationEntry,
    item_from_homebox,
    item_from_snapshot,
    locations_from_tree,
    parse_time,
)
from .snapshot import read_snapshot, write_snapshot
from .vectors import EmbedderSource, ItemVectors, embedding_text, no_embedder

if TYPE_CHECKING:
    from ..homebox.client import HomeboxWrite

FETCH_WORKERS = 4
"""Full item fetches in flight during a refresh; the client's read limiter sets the pace."""

RETRY_AFTER_FAILURE = 45.0
"""Seconds after a failed refresh before a request (``ensure_fresh``) starts another; an explicit
``refresh`` runs at once."""

CORPUS_EVERY_WHILE_BUILDING = 1.0
"""Seconds a first build keeps the word index (``corpus``) before a search rebuilds it: items
arrive one by one, and a rebuild per item would block every search on the event loop."""

SAVE_EVERY = 30.0
"""Seconds between snapshot saves while a refresh runs, so a restart mid-build keeps its progress."""

EMBED_BATCH = 256
"""Items embedded per thread call: between batches the index takes writes and answers searches."""


class HomeboxReader(Protocol):
    """The reads the index makes: a subset of ``HomeboxClient`` (tests pass a fake)."""

    async def list_items(self, token: str, *, include_archived: bool = False) -> dict[str, Any]: ...

    async def get_item(self, token: str, item_id: str) -> dict[str, Any]: ...

    async def get_item_paced(self, token: str, item_id: str) -> dict[str, Any]: ...

    async def list_tags(self, token: str) -> list[dict[str, Any]]: ...

    async def get_location_tree(self, token: str) -> list[dict[str, Any]]: ...


@dataclass(frozen=True, slots=True)
class IndexStatus:
    """Where the index stands. ``building``: the first build is running (results come from what is
    indexed so far, ``indexed`` of ``total``; otherwise both are the number of items held).
    ``refreshing``: a refresh is reading Homebox (its vectors and save may still follow).
    ``updated_at``: when the last refresh finished (ISO 8601, UTC), ``None`` before the first."""

    building: bool
    refreshing: bool
    indexed: int
    total: int
    updated_at: str | None


def _is_location(entity: dict[str, Any]) -> bool:
    return bool((entity.get("entityType") or {}).get("isLocation"))


def _created(summary: dict[str, Any]) -> datetime:
    return parse_time(summary.get("createdAt") or "")


def _is_not_found(error: HomeboxAPIError) -> bool:
    return error.context.get("status_code") == 404


class SearchIndex:
    """One group's index. Read it through ``homebox_companion.search.search`` and the lookups
    below; change it only through ``refresh`` and ``apply``."""

    def __init__(self, group_id: str, snapshot: Path | None = None, *, embedder: EmbedderSource = no_embedder) -> None:
        self.group_id = group_id
        self.snapshot = snapshot
        """Where the index is saved after every refresh (``None``: kept in memory only)."""
        self.embedder = embedder
        """Gives the embedder behind Maybe you meant (``None`` or unavailable: no vectors)."""
        self.vectors = ItemVectors()
        self.items: dict[str, IndexedItem] = {}
        self.locations: dict[str, IndexedLocation] = {}
        self.tags: dict[str, str] = {}
        """Tag names by id."""
        self.complete = False
        """A refresh has finished at least once: every item Homebox had then is in the index."""
        self.stale = True
        """Homebox may hold changes the index lacks (new, or loaded from a snapshot): the next
        request refreshes it (``ensure_fresh``)."""
        self.updated_at: str | None = None
        self.changed = False
        """Changed since it was last saved or loaded."""
        self.revision = 0
        """Counts every change to items, Tags or locations, so what the search function derives
        from them (``matching.Corpus``) knows when to rebuild."""
        self._corpus: Corpus | None = None
        self._corpus_built_at = 0.0
        self._task: asyncio.Task[None] | None = None
        self._reading = False
        self._embedding: asyncio.Task[None] | None = None
        self._pending = 0
        self._total = 0
        self._written: set[str] = set()
        self._failed_at: float | None = None
        self._saving = asyncio.Lock()
        self._saved_at = time.monotonic()
        self._periodic_save: asyncio.Task[None] | None = None

    # -- reading ---------------------------------------------------------------------------

    @property
    def status(self) -> IndexStatus:
        refreshing = self.refreshing
        building = refreshing and not self.complete
        if building:
            indexed, total = self._total - self._pending, self._total
        else:
            indexed = total = len(self.items)
        return IndexStatus(
            building=building,
            refreshing=refreshing,
            indexed=indexed,
            total=total,
            updated_at=self.updated_at,
        )

    @property
    def refreshing(self) -> bool:
        """A refresh is reading Homebox. Its tail (making vectors, saving) doesn't count: the
        text index is up to date by then, and a client waiting for the refresh can stop."""
        return self._reading

    @property
    def corpus(self) -> Corpus:
        """The words of every item for matching, rebuilt when the index changed since it was built
        (during a first build at most every ``CORPUS_EVERY_WHILE_BUILDING`` seconds)."""
        corpus = self._corpus
        if corpus is not None and corpus.revision != self.revision:
            held = self.status.building and time.monotonic() - self._corpus_built_at < CORPUS_EVERY_WHILE_BUILDING
            if not held:
                corpus = None
        if corpus is None:
            corpus = Corpus(self, self._corpus.words_cache if self._corpus else None)
            self._corpus, self._corpus_built_at = corpus, time.monotonic()
        return corpus

    def path(self, item: IndexedItem) -> list[IndexedLocation]:
        """The item's path as its item page shows it: Rooms first, then its location, then the
        container items it sits in (Homebox lets an item's parent be an item), the nearest last."""
        containers: list[IndexedLocation] = []
        parent_id, seen = item.parent_id, {item.id}
        while parent_id in self.items and parent_id not in seen:
            seen.add(parent_id)
            container = self.items[parent_id]
            containers.append(IndexedLocation(id=container.id, name=container.name, parent_id=container.parent_id))
            parent_id = container.parent_id
        return self.location_path(parent_id) + containers[::-1]

    def location_of(self, item: IndexedItem) -> str | None:
        """The id of the location the item is in, through any container items; ``None`` when unknown."""
        parent_id, seen = item.parent_id, {item.id}
        while parent_id in self.items and parent_id not in seen:
            seen.add(parent_id)
            parent_id = self.items[parent_id].parent_id
        return parent_id if parent_id in self.locations else None

    def count_inside(self, item_id: str) -> int:
        """How many items sit in this one at any depth (gone ones not, like ``location_entries``)."""
        children: defaultdict[str, list[IndexedItem]] = defaultdict(list)
        for item in self.items.values():
            if item.parent_id:
                children[item.parent_id].append(item)
        count, seen, containers = 0, {item_id}, [item_id]
        while containers:
            for item in children[containers.pop()]:
                if item.id in seen:
                    continue
                seen.add(item.id)
                containers.append(item.id)
                count += not item.gone
        return count

    def contents(self, item_id: str) -> list[IndexedItem]:
        """The items directly inside this one, by name (gone ones not)."""
        inside = (item for item in self.items.values() if item.parent_id == item_id and not item.gone)
        return sorted(inside, key=lambda item: item.name.casefold())

    def location_path(self, location_id: str | None) -> list[IndexedLocation]:
        """A location's path, Rooms first, itself last; ``[]`` for an unknown location."""
        path: list[IndexedLocation] = []
        seen: set[str] = set()
        while location_id and location_id in self.locations and location_id not in seen:
            seen.add(location_id)
            location = self.locations[location_id]
            path.append(location)
            location_id = location.parent_id
        return path[::-1]

    def tag_refs(self, item: IndexedItem) -> list[tuple[str, str]]:
        """The item's Tags as (id, name) from the tag list (Tags Homebox no longer has are left out)."""
        return [(tag_id, self.tags[tag_id]) for tag_id in item.tag_ids if tag_id in self.tags]

    def tag_names(self, item: IndexedItem) -> list[str]:
        """The item's Tag names (see ``tag_refs``)."""
        return [name for _, name in self.tag_refs(item)]

    def location_entries(self) -> list[LocationEntry]:
        """Every location with its path and item count (nested items included, gone ones not)."""
        counts: dict[str, int] = dict.fromkeys(self.locations, 0)
        for item in self.items.values():
            if item.gone:
                continue
            for location in self.location_path(self.location_of(item)):
                counts[location.id] += 1
        return [
            LocationEntry(
                location=location, path=tuple(self.location_path(location.id)), item_count=counts[location.id]
            )
            for location in self.locations.values()
        ]

    # -- refreshing ------------------------------------------------------------------------

    def refresh(self, reader: HomeboxReader, token: str) -> asyncio.Task[None]:
        """Start a refresh, or join the one running. Await the task to wait for all of it (vectors
        and save included); it never raises (a failed refresh is logged and leaves the index ``stale``)."""
        if self._task is None or self._task.done():
            self._reading = True  # already for whoever reads the status before the task starts
            self._task = asyncio.create_task(self._refresh(reader, token), name=f"search-refresh-{self.group_id}")
        return self._task

    def ensure_fresh(self, reader: HomeboxReader, token: str) -> None:
        """Start a refresh when the index is ``stale`` and none is running (first build, restart),
        unless the last one failed less than ``RETRY_AFTER_FAILURE`` seconds ago."""
        failed_lately = self._failed_at is not None and time.monotonic() - self._failed_at < RETRY_AFTER_FAILURE
        if self.stale and not self.refreshing and not failed_lately:
            self.refresh(reader, token)

    async def _refresh(self, reader: HomeboxReader, token: str) -> None:
        self._written = set()
        try:
            listing = await reader.list_items(token, include_archived=True)
            summaries: list[dict[str, Any]] = [s for s in listing.get("items") or [] if s.get("id")]
            self._set_tags(await reader.list_tags(token))
            self._set_locations(await reader.get_location_tree(token))
            listed = {summary["id"] for summary in summaries}
            for item_id in [i for i in self.items if i not in listed and i not in self._written]:
                del self.items[item_id]
                self._touch()
            wanted = [s["id"] for s in sorted(summaries, key=_created, reverse=True) if self._differs(s)]
            self._total, self._pending = len(summaries), len(wanted)
            await self._fetch_all(reader, token, wanted)
            self.complete = True
            self.stale = False
            self._failed_at = None
            self.updated_at = datetime.now(UTC).isoformat()
            self._touch()
            logger.info(f"Search index for group {self.group_id}: {len(self.items)} items, {len(wanted)} fetched")
        except Exception as error:
            self._failed_at = time.monotonic()
            logger.warning(f"Search index refresh for group {self.group_id} failed: {error!r}")
        finally:
            self._pending = 0
            self._reading = False
        await self.embed()
        await self.save()

    # -- vectors ---------------------------------------------------------------------------

    def embed(self) -> asyncio.Task[None]:
        """Make the vectors of items whose embedding text changed (all of them after a model
        change), or join the pass running. Await the task to wait; it never raises. Does nothing
        before the text index is complete or without an available embedder."""
        if self._embedding is None or self._embedding.done():
            self._embedding = asyncio.create_task(self._embed(), name=f"search-embed-{self.group_id}")
        return self._embedding

    def embedding_texts(self) -> dict[str, str]:
        """Every item's embedding text, by item id (items without any text left out)."""
        texts: dict[str, str] = {}
        for item in self.items.values():
            path = self.path(item)
            text = embedding_text(item, self.tag_names(item), path[-1].name if path else None)
            if text:
                texts[item.id] = text
        return texts

    async def _embed(self) -> None:
        embedder = self.embedder()
        if embedder is None or not self.complete:
            return
        try:
            if not await asyncio.to_thread(lambda: embedder.available):
                return
            if self.vectors.model_id != embedder.model_id:
                self.vectors.reset(embedder.model_id)
                self.changed = True
            made = 0
            while True:
                texts = self.embedding_texts()
                if self.vectors.prune(texts):
                    self.changed = True
                batch = list(self.vectors.outdated(texts).items())[:EMBED_BATCH]
                if not batch:
                    break
                matrix = await asyncio.to_thread(embedder.embed_texts, [text for _, text in batch])
                self.vectors.put(batch, matrix)
                self.changed = True
                made += len(batch)
            if made:
                logger.info(f"Search index for group {self.group_id}: {made} item vectors made")
        except Exception as error:
            logger.warning(f"Search index vectors for group {self.group_id} failed: {error!r}")

    # -- snapshot --------------------------------------------------------------------------

    async def save(self) -> None:
        """Save the index to its snapshot when it changed since it was last saved or loaded. Saves
        run one at a time; the snapshot is built and written in a thread from a copy of the index."""
        snapshot = self.snapshot
        if snapshot is None:
            return
        async with self._saving:
            if not self.changed:
                return
            copy = self._frozen()
            self.changed = False
            self._saved_at = time.monotonic()
            try:
                await asyncio.to_thread(lambda: write_snapshot(snapshot, copy.to_snapshot()))
            except OSError as error:
                self.changed = True
                logger.warning(f"Could not save the search index snapshot {snapshot}: {error!r}")

    def _save_now_and_then(self) -> None:
        """During a refresh: save in the background every ``SAVE_EVERY`` seconds (a task of its
        own, so a failing fetch worker that is cancelled never cancels a save half-way)."""
        due = time.monotonic() - self._saved_at >= SAVE_EVERY
        if due and (self._periodic_save is None or self._periodic_save.done()):
            self._periodic_save = asyncio.create_task(self.save(), name=f"search-save-{self.group_id}")

    def _frozen(self) -> SearchIndex:
        """A copy of what the snapshot holds, safe to read in a thread while the index changes."""
        copy = SearchIndex(self.group_id)
        copy.items, copy.locations, copy.tags = dict(self.items), dict(self.locations), dict(self.tags)
        copy.vectors = self.vectors.copy()
        copy.complete, copy.updated_at = self.complete, self.updated_at
        return copy

    def to_snapshot(self) -> dict[str, Any]:
        """The index as plain data (``snapshot.write_snapshot`` adds the format version)."""
        return {
            "group_id": self.group_id,
            "complete": self.complete,
            "updated_at": self.updated_at,
            "tags": self.tags,
            "locations": [asdict(location) for location in self.locations.values()],
            "items": [asdict(item) for item in self.items.values()],
            "vectors": self.vectors.to_snapshot(),
        }

    @classmethod
    def load(cls, group_id: str, snapshot: Path, *, embedder: EmbedderSource = no_embedder) -> SearchIndex:
        """The group's index from its snapshot, or an empty one (no snapshot, another format
        version): either way ``stale``, so the next request refreshes or builds it."""
        index = cls(group_id, snapshot, embedder=embedder)
        data = read_snapshot(snapshot)
        if data is None:
            return index
        try:
            index.items = {raw["id"]: item_from_snapshot(raw) for raw in data["items"]}
            index.locations = {raw["id"]: IndexedLocation(**raw) for raw in data["locations"]}
            index.tags = dict(data["tags"])
            index.vectors = ItemVectors.from_snapshot(data["vectors"])
        except (KeyError, TypeError, ValueError) as error:
            logger.warning(f"Search index snapshot {snapshot} doesn't fit this version, rebuilding: {error!r}")
            return cls(group_id, snapshot, embedder=embedder)
        index.complete = bool(data.get("complete"))
        index.updated_at = data.get("updated_at")
        return index

    def _differs(self, summary: dict[str, Any]) -> bool:
        known = self.items.get(summary["id"])
        return (
            known is None
            or known.updated_at != (summary.get("updatedAt") or "")
            or known.image_id != (summary.get("imageId") or None)
        )

    async def _fetch_all(self, reader: HomeboxReader, token: str, item_ids: list[str]) -> None:
        queue: asyncio.Queue[str] = asyncio.Queue()
        for item_id in item_ids:
            queue.put_nowait(item_id)

        async def worker() -> None:
            while not queue.empty():
                item_id = queue.get_nowait()
                try:
                    raw = await reader.get_item_paced(token, item_id)
                except HomeboxAPIError as error:
                    if not _is_not_found(error):
                        raise
                    raw = None  # deleted since the listing
                if item_id not in self._written:
                    if raw is None:
                        self._remove(item_id)
                    else:
                        self._upsert(raw)
                self._pending -= 1
                self._save_now_and_then()

        # A TaskGroup cancels the other workers when one fails, so none outlives the refresh
        try:
            async with asyncio.TaskGroup() as workers:
                for _ in range(min(FETCH_WORKERS, len(item_ids))):
                    workers.create_task(worker())
        except* Exception as failed:
            raise failed.exceptions[0] from None

    # -- writing ---------------------------------------------------------------------------

    async def apply(self, reader: HomeboxReader, token: str, write: HomeboxWrite) -> None:
        """Update the index from one companion write (see ``HomeboxWrite``), then start making the
        vectors whose embedding text it changed (in the background)."""
        await self._apply(reader, token, write)
        self.embed()

    async def _apply(self, reader: HomeboxReader, token: str, write: HomeboxWrite) -> None:
        match write.kind:
            case "item":
                entity = write.entity
                if entity is None:
                    try:
                        entity = await reader.get_item(token, write.entity_id)
                    except HomeboxAPIError as error:
                        if not _is_not_found(error):
                            raise
                        self._written.add(write.entity_id)
                        self._remove(write.entity_id)
                        return
                if _is_location(entity):
                    self._set_locations(await reader.get_location_tree(token))
                else:
                    self._written.add(write.entity_id)
                    self._upsert(entity)
                    parent_id = self.items[write.entity_id].parent_id
                    if parent_id and parent_id not in self.locations and parent_id not in self.items:
                        self._set_locations(await reader.get_location_tree(token))  # a location made since
            case "item_deleted":
                if write.entity_id in self.locations:
                    self._set_locations(await reader.get_location_tree(token))
                self._written.add(write.entity_id)
                self._remove(write.entity_id)
            case "tag":
                self._set_tags(await reader.list_tags(token))
            case "location":
                self._set_locations(await reader.get_location_tree(token))

    def _upsert(self, raw: dict[str, Any]) -> None:
        item = item_from_homebox(raw)
        self._learn_names(raw)
        self.items[item.id] = item
        self._touch()

    def _learn_names(self, raw: dict[str, Any]) -> None:
        """Tags the item names that the tag list doesn't have yet (made since). An unknown parent
        is never guessed into a location: it may be a container item (``apply`` reloads the tree)."""
        for tag in raw.get("tags") or []:
            if tag.get("id") and tag["id"] not in self.tags:
                self.tags[tag["id"]] = tag.get("name") or ""

    def _touch(self) -> None:
        self.changed = True
        self.revision += 1

    def _remove(self, item_id: str) -> None:
        if self.items.pop(item_id, None) is not None:
            self._touch()

    def _set_tags(self, tags: Iterable[dict[str, Any]]) -> None:
        self.tags = {tag["id"]: tag.get("name") or "" for tag in tags if tag.get("id")}
        for item_id, item in self.items.items():
            # Homebox takes a deleted Tag off every item without moving `updatedAt`, so no refresh
            # would ever re-read them: drop the ids the Tag list no longer has.
            if any(tag_id not in self.tags for tag_id in item.tag_ids):
                kept = tuple(tag_id for tag_id in item.tag_ids if tag_id in self.tags)
                self.items[item_id] = replace(item, tag_ids=kept)
        self._touch()

    def _set_locations(self, tree: list[dict[str, Any]]) -> None:
        self.locations = locations_from_tree(tree)
        self._touch()
