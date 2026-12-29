# CLAUDE.md

> For agent-specific guidelines, commands, and pitfalls: see [AGENTS.md](AGENTS.md)

---

## Project Overview

**Homebox Companion** is an AI-powered companion app for [Homebox](https://github.com/sysadminsmedia/homebox), a self-hosted inventory management system. Users photograph household items; AI vision models identify and catalog them automatically.

**Shell:** `/login` → Home at `/` (search, shortcuts, Recently added). Phone layout below 1024px (tab bar, More sheet), desktop sidebar and top bar from 1024px.

**Scan a shelf (touch devices only):** `/shelf/location` → `/shelf/capture` → `/shelf/review` → `/shelf/done`: Location, Capture (tiles), Find items (AI reads each tile into cards), Review (cards, duplicates, Print n), Submit all (one `POST /api/items/quick-add` per card, then its photos). Mouse devices are redirected to Home from `/move`, `/relocate` (which redirects to `/move`) and `/shelf/*`. The old routes `/location`, `/capture`, `/review`, `/summary` and `/success` redirect to `/shelf/location`.

**Camera scan (touch devices only):** the Scan button opens a full-screen camera in place (`lib/components/camera/ScanCamera.svelte`, state in `lib/scan/camera/`); codes go to the scan router (`lib/scan/`). Inside the Move task the Scan button opens the task's camera strip instead (`ScanTask.openCamera`). `/scan?code=` is only a redirect that applies the scan rule.

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Backend | Python 3.14+, FastAPI, Uvicorn, LiteLLM |
| Frontend | SvelteKit (SPA mode), Svelte 5 runes, TypeScript, Tailwind CSS, Vite |
| HTTP Client | HTTPx (async) |
| Image Processing | Pillow |
| Config | pydantic-settings, PyYAML |
| Logging | Loguru |
| Deployment | Docker (multi-stage), Docker Compose |

---

## Where Things Live

- `src/homebox_companion/`: the Python library: `ai/` (LiteLLM calls, prompts), `core/` (config, `HBC_*` settings), `homebox/` (async Homebox client), `chat/`, `mcp/`, `tools/vision/`.
- `server/`: FastAPI app (`app.py`), one `APIRouter` per domain in `server/api/` mounted at `/api/<domain>`, request/response models in `server/schemas/`.
- `server/services/item_state.py`: the item state service, the only writer of Lent out / Returned / Gone / Not gone after all / Move, of Add tag / Remove tag / Merge tags (a Tag merge's per-item write), of Relocate (a location merge's per-item move, loan/gone state kept), of the forced Undo (`undo_item_state(force=True)`, which the Move task and a batch Undo use) and of Keep (the duplicate keep's one write on the kept item: fills, takes, Tags, Asset ID; the steps around it are `server/services/duplicate_keep.py`: copy attachments, clear asset IDs, write, delete last) and of FromDraft (Quick-add's Update this item: a draft's fields, Asset ID and `Barcode`, plus an optional Move, in one write) and of AddQuantity (One more of these: adds to the quantity it reads itself, so quantity is in the Undo snapshot), each one GET-merge-PUT with an Undo snapshot. The chat tools reach it through `ItemStates` (`mcp/item_states.py`), which the server injects into `ToolExecutor`: the library never imports `server/`. After a state change the frontend re-reads counts and Search in two places: `lib/services/itemStateChange.ts` (the screens) and `lib/services/chatToolRefresh.ts` (chat approvals); a new write path calls one of them (`itemStateChange.ts` exports `refreshAfterItemWrite`: counts, an open Search, the Cleanup total and `itemWriteSignal`; `changeItemState`, `tagItem.ts` and `addItemPhotos.ts` already call it).
- `server/services/locations.py`: the location service, the only writer of locations (create, merge update, move guard, delete guard, delete that moves gone items), behind `POST`/`PATCH`/`DELETE /api/locations`. Homebox's update is a full replace and its delete orphans contents, so never call the client's location writes from a route or tool. The chat tools reach it through `Locations` (`mcp/locations.py`), which the server injects into `ToolExecutor` as `services/location_tools.py`. The Catch-all flag lives in `services/catch_all.py` (keyed by Homebox group); every server read of it goes through `flagged_in(store, index)`, which drops flags of deleted locations. After a location write the frontend re-reads the tree and Search through one helper, `lib/services/locationWrite.ts` (`refreshAfterLocationWrite`: the tree, Search and the Cleanup total); a new location write path calls it.
- `frontend/src/routes/`: SvelteKit SPA routes; `routes/dev/` is dev-only (404 in builds).
- `frontend/src/lib/components/item-page/` (the item page's card, rows, photos, status card), `state-sheets/` (Lend, Gone, Delete, location picker sheets, reused by bulk actions), `tag-picker/`.
- Photos (spec #183): `lib/components/photos/PhotoAddTiles.svelte` (Camera and Gallery on touch, one choose-files button on mouse: every place that adds photos) and `lib/components/photo-edit/CropRotateEditor.svelte` (Crop & rotate; maths in `lib/photos/cropRotate.ts`, canvas in `photo-edit/photoCanvas.ts`). A Camera button is `photos/CameraInput.svelte`: the shot waits in `lib/photos/cameraShot.svelte.ts` while Crop & rotate is open on it (`photo-edit/CameraShotReview.svelte`, mounted by the root layout), and is handed over only after Use photo; a new camera button uses it. Quick-add's photos are `quick-add/PhotosField.svelte` over `workflows/quickAddPhotos.svelte.ts`: the phone's big photo (viewed photo, Make primary, Crop & rotate saved with `replace`, Remove), shared by Add item and the shelf card sheet (where the shelf photo's crop is remembered: `PhotoCrops` in `quick-add/fieldsSession.ts`, stored as the card's `crop`). The item page's Crop & rotate is in `item-page/PhotoViewer.svelte`, saved through `itemDetailWorkflow.replacePhoto` (upload, primary if the original was, delete, reload).
- `frontend/src/routes/move/` + `lib/workflows/moveTask.svelte.ts` + `lib/components/move/`: the Move task (`/move`; `/relocate` redirects to it). `MoveTask` owns the Destination and the log, files items through `lib/services/destinationWriter.ts` and keeps done rows in `lib/services/undoStore.svelte.ts` (IndexedDB `hbc-move`); `lib/scan/moveCode.ts` classifies its codes. `lib/workflows/moveVisit.svelte.ts` keeps the `MoveTask` across a detour to an item, location, barcode or tag page; `components/move/MoveVisitGuard.svelte` (root layout) ends it on leaving for elsewhere and asks first while items are waiting or not filed. Its camera strip (`components/camera/CameraStrip.svelte`) is opened through `ScanTask.openCamera`, and shares the stream/decode loop with the full-screen camera in `lib/scan/camera/cameraSession.svelte.ts`.
- `frontend/src/lib/selection/` + `components/selection/`: multi-select on Search and the location page (touch devices: long-press, phone bar; desk: checkboxes, desk bar). `Selection` holds the ticks, `BulkActions` (`bulkActions.svelte.ts`) is the screen's controller (re-reads the ticked items, orders them as the screen lists them), `useSelectionScreen` wires select mode (bar, Back, leaving). `lib/services/bulkActions.ts` holds the actions as data (specs and confirm text), `bulkRunner.svelte.ts` runs them four at a time (confirm, result sheet, batch Undo, Retry failed), `readThenWrite.ts` is the one-item skeleton behind `destinationWriter.ts` and `tagWriter.ts`, and `undoStore.svelte.ts` keeps the Move log, the last batch and the Destination. Print tags is `lib/workflows/bulkPrintTags.svelte.ts`.
- `frontend/src/lib/workflows/mergeFlow.svelte.ts` + `lib/services/mergeRunner.svelte.ts` + `lib/cleanup/merge/plan.ts` + `components/cleanup/MergeFlowSheet.svelte` / `MergeRunSheet.svelte`: the N-way merge (Cleanup: Tags and locations): pick, survivor and final name, summary, then the runner (one write per item, four at a time, Retry failed, no Undo, `finish` deletes the merged-away last). A kind plugs in with a `MergeKind` (`workflows/tagMerge.svelte.ts`) and a `MergeJob` (`services/tagMerge.ts`).
- `server/services/cleanup.py`: the problems service (`Cleanup`: overview, rows, groups, item), the only reader of what Cleanup lists and the only writer of Dismissals (`services/dismissals.py`, whose `KINDS` is where a new kind registers). The finders are `item_problems.py`, `duplicate_groups.py`, `shared_asset_ids.py`, `messy_tags.py` and `messy_locations.py`; a new group kind is a finder, a `Cleanup._build` line, `dismissals.KINDS`, the schema `GroupKind` and `lib/cleanup/kinds.ts` + `groups.ts`. Routes: `server/api/cleanup.py` (`/api/cleanup`). `services/duplicate_keep.py` is Keep (attachments, fields, children, deletes, last).
- `server/services/tags.py`: the Tag service, the only writer of Tag rename (name-clash 409) and delete (only-if-unused guard), behind `PATCH`/`DELETE /api/tags` and, through `Tags` (`mcp/tags.py`) and `services/tag_tools.py`, the chat tools. Asset ID writes (`entity_writes.put_asset_id`, Shared asset ID's clears and Move tag here) are the documented exception to the item state and location services: an asset-ID-only PUT keeps every other field.
- `frontend/src/lib/cleanup/` (kinds, groups, queue, rooms, counts, keep plan, compare rows), `workflows/cleanup.svelte.ts` (`CleanupPage`, the only place the lists and writes of Cleanup live), `oneAtATime.svelte.ts`, `roomWalk.svelte.ts` (Room walk), `needsALook.svelte.ts`, `compare.svelte.ts`, `components/cleanup/` (`GroupFixHost` is the one dispatch from a group to its pane; test stubs are in `tests/`) and `routes/cleanup/`. Photo fix lives in `item-detail.svelte.ts` (`addPhotos(..., { photoFix })`, the replacements) and `components/item-page/`. After a Tag write call `services/tagWrite.ts` (`refreshAfterTagWrite`).
- `frontend/src/routes/shelf/` (`+layout.svelte` holds the session, the Continue / Start new choice and registers the one scan task; `location`, `capture`, `review`, `done`) + `lib/components/shelf/` + `lib/shelf/` (pure models: tiles, cards, review rows, left out, duplicates, submit, Print n) + `lib/scan/shelfScan.svelte.ts` / `shelfCode.ts` (scans per step). The session is `lib/workflows/shelfSession.svelte.ts` (`shelfSession`) over `lib/services/shelfSessionStore.ts` (IndexedDB `hbc-shelf-session`: one record per device plus photo Blobs in their own store; the retired `hbc-scan-recovery` database is dropped on first use). Logout and a collection switch call `shelfSession.discard()`. What Capture and Review do to the session (with their toasts and Undo) is `shelfCapture.svelte.ts` / `shelfReview.svelte.ts`; each owns its scan (`CaptureScan` / `ReviewScan`, both over the one dispatcher `lib/shelf/scanDispatch.svelte.ts`). Runners: `shelfAnalysis.svelte.ts` (one `/detect` per tile), `shelfDuplicates.svelte.ts`, `shelfSubmit.svelte.ts`, `shelfPrintN.svelte.ts`; the card form is `shelfCardForm.svelte.ts` (one session per card, ended with `finish` then `close`) + `QuickAddFields`, and `shelfCardPager.svelte.ts` owns which card is open (Previous, Next, Leave out). Server: `POST /api/items/likely-duplicates/batch` (`server/api/duplicates.py`); `/detect` carries no duplicate match.
- `frontend/src/lib/workflows/`: workflow services and screen state (see below).
- Shared parts (spec #192), reuse them:
  - `components/BottomBar.svelte`: a task screen's bottom bar; publishes its height (`utils/publishHeight.ts`).
  - `services/undoableToast.ts`: toasts with Undo (`undoableToast` for writes, `notify` for on-screen changes).
  - `scan/camera/cameraResult.svelte.ts`: what a scan did, on the open camera's card; `tellScan` for refusals.
  - `services/addItemPhotos.ts`: photos onto an existing item.
  - `components/PrinterReason.svelte`: why printing is off, with Retry.
  - `locations/pickedPlaces.ts`: the pickers' Recent places; `navigation/itemBack.ts`: the item page's back link.
- `frontend/src/lib/navigation/`: nav entries as data (`config.ts`, which later specs extend), the `/` shortcut (`shortcuts.ts`), safe login return-to (`returnTo.ts`). Route guards: `lib/utils/routeGuard.ts`.
- `frontend/src/lib/components/shell/`: phone header, tab bar, More sheet; desktop sidebar and top bar.
- `frontend/src/lib/stores/`: `device.svelte.ts` (touch vs mouse, wide layout), `theme.svelte.ts`, `shell.svelte.ts` (header title).
- `frontend/src/lib/theme/tokens.js`: single source of the colour, type and spacing tokens; `tailwind-plugin.js` exposes them by DESIGN.md role name; `contrast.test.ts` checks them. The look itself is defined in `DESIGN.md`.

---

## Key Architectural Decisions

### Item Creation is Two-Step
Homebox API requires: `POST /items` (create) → `PUT /items/{id}` (extended fields: manufacturer, model, serial number). See `server/api/items.py`.

### Prompt Customizations Replace Defaults
User-defined instructions in `ai/prompts.py` **replace** the hardcoded defaults entirely—they are not appended. Don't concatenate.

### Field Preferences: Three-Layer Override
`hardcoded defaults → env vars → config file` (each layer fully overrides the previous). See `core/field_preferences.py`.

### Workflow Services Own Frontend State
Pages are thin views. All shelf scan, Quick-add and Move state lives in `lib/workflows/`. Never mutate workflow state directly from page components—use service methods.

### LiteLLM for All LLM Calls
All AI interactions go through LiteLLM for multi-provider support. Officially supported models: `gpt-5-mini`, `gpt-5-nano`. Other models require `HBC_LLM_ALLOW_UNSAFE_MODELS=true`.

### SPA Served from FastAPI
The SvelteKit frontend is built once and copied to `server/static/`. FastAPI serves it with a catch-all fallback to `index.html` for client-side routing.

---

## Agent skills

### Issue tracker

GitHub Issues on nicojeske/homebox-companion (a fork; never file to upstream Duelion/homebox-companion), via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
