# Own search index instead of Homebox's search

Homebox's `q` search is a plain substring match, probably over only name and description, with no ranking and no typo tolerance. Finding things is a core part of upkeep, so the companion keeps its own server-side fuzzy index over every item field (name, description, tags, location path, manufacturer, model, serial, notes, custom fields), and both the search screen and the chat assistant's tools search through it. The cost is a cache that can lag behind edits made directly in Homebox. That's acceptable for a single household that edits mostly through the companion: the index reloads when the app opens, after the companion's own writes, and on pull-to-refresh. The index is kept per Homebox group and saved as a snapshot in the data directory, so a restart doesn't refetch every item; a refresh re-fetches only items whose `updatedAt` changed.

## Considered Options

- **Keep Homebox `q` as-is**: rejected, because typos and other fields go unmatched and results aren't ranked.
- **Retry Homebox `q` with spelling variants on zero results**: rejected, because it's still unranked and still limited to the fields Homebox searches.
- **Index in the browser only**: rejected, because the chat tools would keep the weak search and the app would have two different search behaviours.
