# Homebox API for upkeep: disposal, lending, pre-printed asset tags

Research for wayfinder ticket #4 (map #1). Throwaway branch, not for merge.

**Sources.** Homebox source at tag `v0.26.1` (`github.com/sysadminsmedia/homebox`, commit `1b40a9efbeccdcbf9ef987413ec0579297087b3e`), paths under `backend/` and `frontend/`; Homebox config docs (`docs/src/content/docs/en/quick-start/configure/index.mdx`); and live probes against `ghcr.io/sysadminsmedia/homebox:0.26.1` (the `homebox_container` fixture) in `tests/test_upkeep_api_probe_live.py`. Where a claim is "observed", it comes from that probe. Everything is the entity API (`/api/v1/entities`); items and locations are both `Entity` rows.

## Cross-cutting gotcha: `PUT /entities/{id}` is a full replace

`UpdateByGroup` (`internal/data/repo/repo_entities.go:1436`) writes every column from the body. Observed:

- Omitting `assetId` resets it to none (readback `""`).
- Omitting `archived`, `soldDate`, `soldTo`, `soldPrice` resets them (archived false, sold fields empty).
- Omitting `fields` deletes all custom fields (`:1653` deletes any existing field whose ID is not in the payload). Existing fields must be sent back **with their `id`**, otherwise they are deleted and recreated.
- Omitting `notes`, `serialNumber`, etc. blanks them (same `Set*` pattern).

So every upkeep write that goes through PUT must GET the entity first and send the merged whole (this repo's `server/api/items.py` already does it for `assetId`).

`PATCH /entities/{id}` (`EntityPatch`, `repo_entities.go:~100`) accepts only `quantity`, `parentId`, `entityTypeId`, `tagIds`. Observed: `{"archived": true}` returns 200 and **does nothing**. `PATCH {"parentId": ...}` moves an item and keeps its fields and other data (observed). So a move can be a safe one-field PATCH, but disposal and lending-via-fields need PUT.

## 1. Disposal

**Schema** (`internal/data/ent/schema/entity.go`): `archived` (bool, indexed), `sold_date` (optional time), `sold_to` (string), `sold_price` (float), `sold_notes` (string, max 1000). In the API: `archived`, `soldDate`, `soldTo`, `soldPrice`, `soldNotes` on `EntityUpdate`/`EntityOut`; list summaries carry `archived` and `soldDate` only.

**How set.** Only via `PUT`. Observed: one PUT with `archived: true, soldDate: "2026-12-01", soldTo, soldPrice, soldNotes` round-trips all five. `archived` and the sold fields are independent: setting sold fields does **not** archive, and a sold-but-not-archived item stays in default lists (observed). Not-sold disposal (trashed, given away, broken) has no dedicated field; use `archived` plus `soldNotes`/`notes` or a tag. Restoring is a PUT with `archived: false` (observed). `soldDate` is a `types.Date` (plain `YYYY-MM-DD`).

**Archived item behaviour** (`QueryByGroup`, `repo_entities.go:546`; observed):

| Access path | Archived items |
|---|---|
| `GET /entities` (incl. `q=`, `parentIds=`, `tags=`) | Hidden unless `includeArchived=true` |
| `GET /entities?q=%23000-912` (`#` asset search) | Hidden (same query path; `includeArchived` would show it) |
| `GET /assets/{id}` (`QueryByAssetID`) | **Returned**, with `archived: true` (no archived filter) |
| `GET /entities/{id}` | Returned |
| Asset-ID auto-increment (`GetHighestAssetID`) | Counted (no archived filter), so an archived item keeps its ID reserved |

Consequence for scanning: an archived item's asset tag still resolves through `/assets/{id}`, which is the right endpoint for "scan anything" because it does not hide disposed items. The client's `get_item_by_asset_id` already uses it. The client's `list_items` does not pass `includeArchived`, so archived items are invisible to Browse today.

## 2. Lending: no native concept

There is no lent/borrowed field, status, or endpoint in the schema, API, or frontend. Options, each verified against the live container:

| Representation | Write | "Who has my X?" / "what is lent?" | Trade-offs |
|---|---|---|---|
| **Custom fields** (`Lent to` text, optional `Lent since` of type `time`) | PUT with full `fields` list (existing field `id`s must be echoed) | `GET /entities?fields=Lent to=Anna` works: **exact, case-sensitive match on text value** (`anna` and `Ann` return 0). Multiple `fields=` params are OR-combined, not AND (observed). `GET /entities/fields` lists names, `GET /entities/fields/values?field=Lent to` lists distinct borrowers (param is `field`). Free-text `q=` does **not** search custom field values (observed). No "has any value for field X" filter, so "list everything lent" means querying each known borrower, or pulling all items and filtering client-side. | Structured and per-item; stays on the item while it stays in its place. Needs the PUT merge discipline above. Clearing = drop the field from the payload. Field names are a convention only. |
| **Tag** (`Lent out`) | PUT `tagIds`, or `PATCH tagIds` (patch sets the exact list) | `GET /entities?tags=<id>` returns all lent items in one call; `negateTags=true` for the inverse. | Best for the list view, no borrower name or date. Pairs well with custom fields (tag = filter, field = who/when). Tags are not hidden from AI tagging. |
| **Special location** (`Lent out`, or one per borrower) | `PATCH parentId` (one field, no merge needed, observed) | `parentIds=<lent location>` lists items; per-borrower locations give "who" for free. | Loses the real home location unless stored elsewhere (a field `Home` or `notes`), so "put back" needs it. Locations also draw IDs from the asset-ID counter (section 3). Moves-and-lends become one mechanism, which fits "record a move" UX. |
| **`notes`** (free text) | PUT (`notes` max 1000 chars) | `q=` searches notes (observed: `q=Anna` matched `notes="Lent to Anna 2026-12-10"`) | Searchable by substring and cheap, but unstructured, shares the field with other notes, and you cannot list "all lent" except by a fixed phrase. |
| **Maintenance entries** (log row "Lent to Anna", `completedDate`) | `POST /entities/{id}/maintenance` (201 observed) | Per-item history via `GET /entities/{id}/maintenance` (observed). Global `GET /maintenance` returned 500 with no filter and 200 with `status=completed` (`MaintenanceFilters`). | Gives a history/audit trail rather than current state; a lend/return pair needs two entries and a convention. Out-of-scope neighbour ("service, maintenance and warranty records") so risk of conflating. |

Not found: no activity log or "history" endpoint for entity changes, so "lent since / returned" history only exists if one of the above records it.

## 3. Pre-printed asset tags

**Format.** `AssetID` is an `int64` (`internal/data/repo/asset_id_type.go`). Rendered as `%06d` split `NNN-NNN` (`000-085`); 7+ digits just widen the right group (observed: `1234567` reads back `123-4567`). Parsing strips `"` and `-`, then `Atoi`: `000-900`, `000900`, `900` are all the same ID. `0` or `<= 0` means "none" and renders as `""`. Non-numeric input: `GET /assets/abc` and `PUT assetId:"x1"` both return **500** (not 400/422), so the client must validate (this repo's `normalize_asset_id` does).

**Auto-increment.** Config `HBOX_OPTIONS_AUTO_INCREMENT_ASSET_ID` (default `true`; config docs line 41, `internal/sys/config/conf.go:69`). On create, `EntityService.Create` (`service_entities.go:48`) sets `assetId = highest + 1`, where `highest` is the maximum over **all** the group's entities: items, locations, archived. Observed: manual `000-900` on one item makes the next created item `000-901`. Locations created through the API also get IDs from the same counter (observed `000-952`), and `POST /actions/ensure-asset-ids` plus Homebox's startup hook (`app/api/main.go:304`) assign IDs to every entity with ID 0, **locations included**, ordered by creation time.

**Setting an arbitrary ID.**
- **Create ignores it.** `EntityCreate.AssetID` is tagged `json:"-"`. Observed: `POST` with `assetId: "000-777"` returned `000-009`. (Matches the comment in `server/schemas/items.py`.) With auto-increment off, create stores 0.
- **Update sets it.** `PUT /entities/{id}` with `assetId: "000-900"` is stored verbatim (observed), with no range check. Works on locations too (observed `PUT assetId=000-960` on a location; `/assets/000-960` then resolves to it with `entityType.isLocation: true`). So a pre-printed tag can also label a location.
- **Two-step create is therefore forced:** POST (gets an auto ID, burning one number from the counter), then PUT with the real tag ID (what `server/api/items.py` does today). The auto ID is simply overwritten; it leaves a gap in the sequence.

**Collisions.** There is **no uniqueness check**: schema index on `asset_id` is non-unique (`Indexes()`), `UpdateByGroup` does a plain `SetAssetID`. Observed: two items both hold `000-900` after two PUTs, both return 200, and `GET /assets/000-900` returns `total: 2`. Any "link this tag" action must check `/assets/{id}` first and decide what to do on a hit (reassign / refuse).

**Detecting "unassigned".** `GET /assets/{id}` (`v1_ctrl_assets.go`) returns 200 with `{"total": 0, "items": []}` for an ID no entity holds (observed), 404 only from the label endpoint. So a scanned tag is: `total == 0` -> unassigned (or never linked); `total == 1` -> known (item or location, check `entityType.isLocation`; check `archived`); `total > 1` -> data-quality problem (duplicate tag). The endpoint is not filtered by archived or type. Also `GET /entities?q=%23000-900` works but hides archived items, so prefer `/assets/`. The response says nothing about whether the tag was ever printed; "unassigned" really means "free in the database".

**Hazard for pre-printed sheets.** Auto-increment is `highest + 1`. If the sheet runs `000-001..000-200` and you link `000-150` first, the next auto ID becomes `000-151`, which is on the same sheet, and any later auto-assigned entity (including an unrelated location) can silently take a number that is printed on a tag still on the sheet. Worse, `ensure-asset-ids` at startup hands out IDs to ID-less entities. Mitigations (not decided here): link tags for a whole range up front, keep the auto counter well above the sheet range (assign one item the ID after the highest sheet number first, since `highest` includes it), or turn auto-increment off (a Homebox config change, outside this project's scope, and entities then stay at 0 until linked). Whatever is chosen belongs in the spec.

**Label maker symbology.** QR only. `pkgs/labelmaker/labelmaker.go:210` uses `github.com/skip2/go-qrcode`; `/api/v1/qrcode` uses `yeqown/go-qrcode`. A grep for datamatrix/aztec/code128 over the backend finds nothing. The encoded payload is a URL, `{base}/a/{asset-id}` for asset labels (`v1_ctrl_labelmaker.go`) and `{base}/item/{uuid}` / `{base}/location/{uuid}` for entity labels. Homebox's frontend `/a/{id}` simply redirects to `/assets/{id}`. Its label-generator page (`frontend/pages/reports/label-generator.vue`) lays out QR sheets for an asset-ID range and also uses `/a/{id}` URLs. The user's Data Matrix tags are therefore not Homebox-generated; their payload format (bare ID vs URL) is not known from Homebox and needs a look at the actual printed codes (ticket 2's scope). `GET /labelmaker/asset/{id}` returns 404 `failed to find asset id` for an unassigned ID, 200 `image/png` otherwise (observed), so it cannot render labels for blank IDs.

**Related, not asked.** Homebox 0.26 also has `GET /api/v1/products/search-from-barcode` (`v1_ctrl_product_search.go`, backed by upcitemdb.com and configurable via `a.conf.Barcode`); relevant to ticket 3 (product barcode lookup), not verified here.

## Implications for the specs

- Disposal is cheap: one GET-merge-PUT with `archived` (+ optional sold fields); scanning must go through `/assets/` to still find archived items; Browse needs `includeArchived` to show them.
- Lending needs a convention; tag + custom fields covers both "list" and "who/when" with existing server filters, a special location covers it with a one-field PATCH. Decide in ticket 7 (the lending grilling).
- Linking tags requires: normalize -> `GET /assets/{id}` -> branch on total/archived/isLocation -> PUT merge. No server-side guard against duplicates.
- Counter interplay with pre-printed sheets is the main risk to settle before building tag linking.
- Never PUT a partial body.

## Probe log (v0.26.1, demo data)

Run `uv run pytest -m live -s tests/test_upkeep_api_probe_live.py`. Key observed lines are quoted in the sections above. Not verified: statistics endpoint treatment of archived items, `negateTags` combined with archived, behaviour with `HBOX_OPTIONS_AUTO_INCREMENT_ASSET_ID=false`, custom-field `number`/`boolean` filters.
