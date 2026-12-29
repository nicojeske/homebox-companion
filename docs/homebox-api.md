# Homebox API: behaviour the companion relies on

Facts probed against Homebox 0.26 with `pytest.mark.live` tests. Each section names its probe; rerun that probe before relying on a fact after a Homebox upgrade.

## Writing an item (`PUT /entities/{id}`)

Probe: `tests/test_item_state_probe_live.py` (field round-trip).

- **A PUT replaces the whole item.** Keys left out are reset, not kept: `archived` and the sold fields (`soldDate`, `soldTo`, `soldPrice`, `soldNotes`) go back to unset, and custom fields missing from `fields` are deleted. Start every write from `entity_update_payload(GET result)` (`homebox_companion/homebox/payloads.py`) and merge into it.
- **Custom fields keep their id** when changed through `merge_custom_fields` (`server/services/item_fields.py`). New entries without an `id` are appended and get one.
- **Clearing a custom field means leaving it out.** Sending `textValue: ""` keeps the field, empty, with its id.
- **Number fields hold whole numbers.** A PUT with `numberValue: 2.5` answers 500.
- Fields read back with all of `id`, `type`, `name`, `textValue`, `numberValue`, `booleanValue`; the unused ones as `""` / `0` / `false`.
- `soldDate` is `YYYY-MM-DD`; unset reads back `""`, and `None`, `""` or `"0001-01-01"` all clear it. `soldPrice` is a float.
- Two-step create: `POST /items`, then a PUT for the extended fields (manufacturer, model, serial).

## What a write answers

Seen live against 0.26.1 while building the search index's write-through (spec #41, ticket #96; covered by `tests/test_homebox_client_writes.py` with recorded shapes, no live probe).

- `POST /entities`, `PUT /entities/{id}`, `POST /entities/{id}/attachments` and `PUT /entities/{id}/attachments/{aid}` all answer with the **whole item**, as `GET /entities/{id}` returns it (`fields`, `notes`, `parent`, `tags`, and `imageId` when there is a primary photo). `DELETE` answers with nothing.
- `GET /groups` answers with the group the request acts on (`X-Tenant`, else the user's default group); a group the user isn't in answers **403**. `GET /users/self` carries `defaultGroupId` and `groupIds`.
- `GET /entities/tree` lists every location nested under `children` (`id`, `name`, `type: "location"`), one request for the whole tree.

## Reading items

- **Item lists carry no custom fields.** `GET /entities` (lists, search, recent) returns `archived` but not `fields`. A list that needs a custom field (Lent to, Due back) costs one `GET /entities/{id}` per item, or a query on the field's value. Probe: `tests/test_search_index_probe_live.py`.
- **Filter by a custom field's value:** `GET /entities?fields=<Name>=<value>&includeArchived=true`. The match is exact and case-sensitive. Probe: `tests/test_barcode_live.py`.
- **Archived items are hidden from lists** unless `includeArchived=true`. `GET /assets/{id}` (asset ID lookup) includes them. Probe: `tests/test_entity_holders_live.py`.
- **`GET /entities` lists items only** unless `isLocation=true` is passed (then locations only); no call returns both. Without `pageSize` the response is every match in one page (`page: -1`, `pageSize: -1`); with `pageSize` it pages from `page=1`. Probe: `tests/test_search_index_probe_live.py`.
- **Summaries** (list entries) carry `id`, `assetId`, `name`, `description`, `quantity`, `archived`, `createdAt`, `updatedAt`, `parent` (the direct location, one level), `tags` (with names), `purchasePrice`, `soldDate`, `entityType`, and `imageId` (the primary photo's attachment id, absent without one). No `fields`, `notes`, `manufacturer`, `modelNumber` or `serialNumber`. A summary's `updatedAt` equals the full record's, to the nanosecond. Probe: `tests/test_search_index_probe_live.py`.
- **Distinct values of a field:** `GET /entities/fields/values?field=<Name>` returns a flat `list[str]`: raw values (no trimming or case folding, `""` included), archived items included, creation order. The field name is case-sensitive. Probe: `tests/test_item_state_probe_live.py` (Borrower seed).

## What moves `updatedAt`

Probe: `tests/test_search_index_probe_live.py`.

- **Every `PUT /entities/{id}` sets a new `updatedAt`**: a custom field added or changed, Tags added or removed, a move (`parentId`), archiving, and even a PUT that changes nothing. Every companion write is a GET-merge-PUT, so each one moves it.
- **Photo changes don't move it.** Uploading a photo, making another one primary and deleting the primary all leave `updatedAt` as it was. The summary's **`imageId` follows the primary photo** through each of those, so a refresh that compares `updatedAt` *and* `imageId` catches every change the search index holds. Non-primary photos aren't in the index and need no re-fetch.
- Timestamps are RFC 3339 with up to nanoseconds, trailing zeros trimmed (`…16.85469626Z`), so compare them for equality, or parse them, never as strings for order.

## Photos

Probe: `tests/test_item_state_probe_live.py` (photos for AI).

- `attachments` (from `GET /entities/{id}`) are in upload order; the first upload becomes primary; thumbnails are nested in their photo, not separate attachments.
- Homebox stores uploads as they come (a 12 MP camera JPEG stays ~3.5 MB). `encode_image_bytes_to_data_uri` sends ~0.7 MB per 12 MP photo; it is synchronous CPU work, so run it with `asyncio.to_thread`.
- `get_attachment` shares the client's write rate limiter (configured 30/s, burst 10; ~10/s in practice, see below).
- **Deleting the primary photo leaves no primary**: Homebox doesn't promote the next one, and the item's `imageId` goes away. Probe: `tests/test_search_index_probe_live.py`.
- **Hazard: deleting a photo before Homebox has made its thumbnail can wedge Homebox.** Seen by hand (no probe, since it breaks the container): upload two photos, make the second primary, delete it at once. Homebox's thumbnail job then fails (`FOREIGN KEY constraint failed`) and from then on every login and write answers `database is locked (SQLITE_BUSY)` (401 / 500) for as long as watched (over a minute; the container was then removed, so whether a restart clears it is unchecked). Uploading one photo and deleting it at once did not trigger it. Wait until the attachment has its `thumbnail` before deleting it (the companion's item detail answers `attachments[].hasThumbnail`).

## Locations

Probes: `tests/test_location_probe_live.py`, `tests/test_location_service_live.py`.

- **Deleting a location orphans what is inside.** `DELETE /entities/{id}` moves child locations and items (archived ones too, which stay archived) to the top level; there is no guard. The companion's location service refuses a delete unless the place is empty.
- **`PATCH /entities/{id}` with `{"parentId": "<id>"}` moves an entity and touches nothing else**, answering 200 with the full entity. **`{"parentId": null}` is a no-op** (null means "not given"): top level is only reachable through the full-replace PUT with `parentId: null`. The service uses the GET-merge-PUT for every location change.
- **Homebox does not stop a location from becoming its own ancestor**; the service's move guard reads the location tree.

## Sessions and groups

- **Login sets `hb.auth.token` cookies, and Homebox prefers a cookie over the `Authorization` bearer token.** A client that keeps cookies acts as whoever logged in last, for every token it sends. The companion's one shared `HomeboxClient` therefore keeps no cookies (spec #41 live review; regression test `tests/test_homebox_client_writes.py`).
- **A group the user isn't in** (`X-Tenant`) answers 403 on `GET /groups`; the companion passes that on as 403 `FORBIDDEN`.
- **`parent` can be an item** (a container item). The search index follows such a parent up to its location. `GET /entities/{id}/path` names the container items on the way too (root first, the item itself last). Homebox refuses no cycle, and deleting a container item leaves what is inside without a parent. Probe: `tests/test_container_items_live.py`.

## Request rate

Probe: `tests/test_search_index_probe_live.py` (full-build cost).

- **The client's shared limiter gives ~10 requests/s, not 30.** `rate_limiter.per_sec(30, burst=10)` in throttled-py refills its token bucket once per whole second and caps it at the burst, so at most 10 tokens come per second (measured 9.6 to 10.2 req/s). `per_sec(30, burst=30)` does give 30/s. Only writes and `get_attachment` go through it; reads (`get_item`, lists) are not limited.
- Homebox itself is fast: on a local container `GET /entities/{id}` takes ~1 ms and all summaries of ~100 items come in ~3 ms (~300 items: ~10 ms, ~260 KB).
- **Full build** (one summary request, then one `GET /entities/{id}` per item): 1,000 items take ~100 s at the limiter as configured, ~33 s at a real 30/s, ~1 s unlimited on a local container. 500 items: ~50 s / ~17 s; 2,000: ~200 s / ~67 s; 5,000: ~520 s / ~170 s.

## Copying attachments and deleting Tags

Probe: `tests/test_cleanup_probe_live.py` (spec #45, ticket #146).

- **An upload keeps the `type` form field as sent** (`photo`, `manual`, `receipt`, `warranty`, `attachment`). Without it Homebox guesses from the name's extension (`.pdf` → `attachment`, never `manual`), so a copy sends the source's `type`.
- **The attachment's `title` is the `name` form field**, not the multipart file name, and keeps spaces and umlauts. `mimeType` is sniffed from the bytes, not taken from the upload's header; a byte-exact copy keeps it.
- **A photo upload becomes primary by itself only when the item has no photo at all** (other attachment types don't count). An item with photos but no primary (after its primary was deleted) gets a non-primary upload. The `primary=true` form field makes the upload primary in the same call and un-flags the old primary; on non-photo types it is ignored. `upload_attachment(..., primary=True)` and the companion's `POST /items/{id}/attachments` (form field `primary`) send it; Quick-add uses it to retry a primary photo that failed.
- Homebox makes a thumbnail for every image, whatever its `type`; wait for them before deleting (see the hazard under Photos).
- **Keep's order** (`server/services/duplicate_keep.py`): attachments copy first (the kept item waits for its thumbnails when it has no primary photo), the duplicates' asset IDs are cleared (so the kept item's number is free), the kept item's field write, the **children** (items whose parent is a duplicate move to the kept item with `Relocate`, because Homebox's delete orphans contents) and the deletes last.
- `GET /api/cleanup/dismissals` answers the dismissals with `names` (id to name, for items, locations and Tags in the index), so the list needs no extra reads.
- **`DELETE /tags/{id}` never refuses**: a Tag still on items (archived ones too) is deleted (204) and taken off every item, their other Tags kept. A "only if unused" check is the companion's job. Deleting it again answers 204; `GET /tags/{id}` then answers 404, and a PUT whose `tagIds` still names it answers 404.
- **A Tag delete doesn't move the items' `updatedAt`** (record and summary), so the search index's refresh won't re-fetch them.
- **Tags nest** (`parentId`, zero UUID at the top). `GET /entities?tags=<id>&includeArchived=true` also matches items carrying a child of that Tag, so it over-counts a parent's own use. Deleting a parent moves its children to the top level; their items keep them. `GET /groups/statistics/tags` gives a price `total` per Tag, not an item count.

## Parallel state writes

Probe: `tests/test_bulk_state_probe_live.py` (spec #44, bulk actions).

- **Four item state changes at a time are safe.** 40 mixed changes (Move, Lend, Returned, Gone, Not gone after all) and then their 40 Undos, four in flight, through the `/items/{id}/state/*` routes: all 200, no `SQLITE_BUSY`, no limiter rejection, and every item's other custom fields keep their ids and values.
- **The write limiter sets the pace**: one limited PUT per change, so a batch runs at ~10 changes/s whatever the concurrency (1, 4 and 8 in flight: 40 changes in ~3.4 / ~3.3 to ~4.1 / ~4.2 s). More in flight only lengthens each call's wait in the limiter. The limiter isn't first come, first served: at four, one call waited up to ~4 s (median ~20 ms), far below its 30 s timeout.
- Homebox has headroom: with the limiter removed, 4, 16 and 40 concurrent changes all succeeded at ~40 to ~110 changes/s on a local container.
