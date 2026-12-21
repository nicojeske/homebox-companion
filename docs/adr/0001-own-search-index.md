# Own search index instead of Homebox's search

Homebox's `q` search is a plain substring match, probably over only name and description, with no ranking and no typo tolerance. Finding things is a core part of upkeep, so the companion keeps its own server-side fuzzy index over every item field (name, description, tags, location path, manufacturer, model, serial, notes, custom fields), and both the search screen and the chat assistant's tools search through it. The cost is a cache that can lag behind edits made directly in Homebox. That's acceptable for a single household that edits mostly through the companion: the index reloads when the app opens, after the companion's own writes, and on pull-to-refresh. The index is kept per Homebox group and saved as a snapshot in the data directory, so a restart doesn't refetch every item; a refresh re-fetches only items whose `updatedAt` (or primary photo, see below) changed.

## Considered Options

- **Keep Homebox `q` as-is**: rejected, because typos and other fields go unmatched and results aren't ranked.
- **Retry Homebox `q` with spelling variants on zero results**: rejected, because it's still unranked and still limited to the fields Homebox searches.
- **Index in the browser only**: rejected, because the chat tools would keep the weak search and the app would have two different search behaviours.

## Consequences found by the probe

Probed against Homebox 0.26.1 in `tests/test_search_index_probe_live.py` (spec #41, ticket #94); details in `docs/homebox-api.md`.

- **`updatedAt` alone misses photo changes.** Every item PUT moves it (custom fields, Tags, moves, archiving), but uploading, re-choosing or deleting a photo does not. The summary's `imageId` (primary photo id) does follow those, so the refresh re-fetches an item when its `updatedAt` **or** its `imageId` differs from the index. That catches everything the index holds; the summaries need no extra request.
- **Building takes minutes for a large inventory if reads share the write limiter.** The client's shared limiter, configured as 30/s with a burst of 10, gives ~10 requests/s, so a first build of 1,000 items takes ~100 s (~33 s at a real 30/s; Homebox answers a fetch in ~1 ms locally). The build gets its own read limiter of a real 30/s (`per_sec(30, burst=30)`), so it neither crawls nor starves the user's writes; the "Indexing 320 of 850 items…" line covers the wait.
