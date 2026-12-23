---
name: live-env
description: >
  Live environment: run the app against a seeded throwaway Homebox and check it in a browser.
  Use when a change needs seeing in the running app with real data, when checking UI in a
  browser (layout, theme, touch targets, palette), or for a live review of a spec or branch.
---

# Live environment

Scripts live in `scripts/live/`; each has its usage in its header comment.

## Steps

1. **Up.** From the worktree root: `scripts/live/up.sh --fake-llm` (add `--demo` for demo mode, `--no-build` to reuse the last build). It starts a Homebox container, seeds it, builds the frontend into `server/static`, serves it, and prints the app URL, both logins and the Capture test photo. Done when that block prints.
2. **Open.** Driving Orca's browser is the `orca-cli` skill. Create the tab with `orca tab create --url <app-url> --json` and keep `result.browserPageId`. Navigate and reload only through `scripts/live/orca.sh <page> go <url>` / `reload`, which lock out Dark Reader. Sign in as the reviewer user through the login form.
3. **Check.** On every page you judge, run `scripts/live/orca.sh <page> audit` in both themes and on each layout the change touches. Every list in the JSON is a finding; `darkReader` must be `null` or the result is void. The 44px target floor is a touch rule: on mouse layouts `smallTargets` is information.
4. **Playwright-only checks**, when the change touches them: first paint (`pw.py first-paint <app-url>`: `body-inserted` must already show the final theme), the BLE scanner and the camera (see Gotchas). Run them through `uv run --no-sync --with playwright python scripts/live/pw.py ...`; `page` prints the audit, the URL and every toast. For several steps on one page, `pw.py serve ...` (in the background) keeps it open and `pw.py send "<python>"` drives it (helpers in the pw.py header).
5. **Down.** `scripts/live/down.sh`, then close your Orca tab. Done when `docker ps` shows no `hbc-live-*` container and the printed ports are gone from `ss -ltnp`.

## Gotchas

- **Item entity type**: a freshly registered Homebox group has only the Location type, so item creation fails until an `Item` type exists (`POST /api/v1/entity-types {"name":"Item","isLocation":false}`). `seed.py` creates it for both seeded users; do the same for any user you register by hand. Registration also creates default top-level locations (Garage, Kitchen, Office, ...), which the seed reuses.
- **Pepper**: Homebox 0.26 will not start without `HBOX_AUTH_API_KEY_PEPPER` (32+ bytes). `up.sh` passes the one from `tests/conftest.py`.
- **Dark Reader** runs in Orca's browser and repaints Day brown. `<meta name="darkreader-lock">` stops it; it must be re-added after every load, which `orca.sh go/reload/fresh` do. A raw `orca goto` skips it.
- **Stale build**: the service worker keeps serving the previous bundle after a rebuild. In a tab that saw an earlier build, run `orca.sh <page> fresh` before judging anything. Playwright contexts start clean.
- **Ports**: other agents and services hold ports here. `up.sh` picks free ones, or refuses a `--hb-port`/`--app-port` already in use. One environment per worktree; its state is in `.live-env/`. When `up.sh` says an environment is already recorded, another session may be using it: ask the user before you use it or run `down.sh`.
- **Screenshots**: when `orca screenshot` times out, take the shot with Playwright instead: `pw.py page <app-url> <path> --login --preset touch390|mouse1440 --shot <png>`.
- **Touch**: layouts switch on `pointer: coarse`, which a resized window never gets. Orca: `orca viewport --page <page> --width 390 --height 844 --mobile` (`--reset` after). Playwright: `pw.py page --preset touch390` or `touch1280`; the `mouse800`/`mouse1440` presets give the mouse layouts. Check `coarse` in the audit output.
- **BLE scanner**: Orca's browser has no Web Bluetooth. `pw.py page --ble` loads `scripts/live/ble-stub.js`, a fake BCST-47 (`--ble paired`: connected on load); `--scan CODE` (repeatable, `--gap` ms apart, default 150) sends scans. Its header documents `window.__ble`: `scan`, `burst(codes, gapMs)`, `drop`, `power(on)`, `rememberDevice(on)`, `picker(ok)`. Send bursts with a real gap: codes fired in one tick hide timing bugs.
- **Camera**: `pw.py page --camera a13 --click Scan` points Chromium's fake camera at a generated Data Matrix (`qr:`, `ean13:`, ... prefixes, an image path, or `blank`). Orca's browser cannot fake a camera.
- **Printer**: no M110 is attached, and Orca's browser has Web Serial, so even "this browser cannot print" needs a stub. Start with `up.sh --printer-stub`, then `orca.sh <page> printer serial` (a fake M110) or `printer none` (no printing support); in Playwright, `pw.py page --printer serial|none`. The knobs for a printer switched off mid-batch, a dismissed picker or the battery are in the header of `scripts/live/printer-stub.js`; `decode-jobs.py` turns the captured jobs into PNGs.
- **Orca workspace**: a tab created with `--worktree` for a worktree Orca has not opened stays `loaded: false`, and every `--page` command on it returns `browser_tab_not_found`. Create tabs without `--worktree`, so they land in your terminal's workspace.
- **Fake LLM** returns the same two detected items for any photo and one canned chat reply, except two scripted chat phrases that make it call tools so approvals can be walked: "I lent the drill to Jonas until 2026-12-25" (`search_items`, then a `lend_item` approval for the first hit) and "I threw the old kettle away" (`search_items`, then `mark_gone` "Thrown away"). The seed has no "old kettle": create one first. Anything else needs a real model (export `HBC_LLM_*` and drop `--fake-llm`). Every request's prompt lands in `.live-env/fake-llm.log` as a `PROMPT [...]` line: grep it to check what the app told the AI.
