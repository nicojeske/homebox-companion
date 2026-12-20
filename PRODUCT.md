# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

One person running one household's inventory in a self-hosted Homebox. Two scenes:

- **Walking the house** with an Android phone (Chromium PWA) and a BCST-47 BLE scanner: rooms, basement, storage, garage, inside cupboards. Light is mixed and often dim. One hand is usually busy with the scanner or the item itself.
- **At the desk** in a desktop browser: Cleanup, merges, bulk actions, batch tag printing, item edits, search.

## Product Purpose

A companion to Homebox built around **upkeep**: adding single new things, recording moves, disposals and lending, finding things, and fixing data quality. Onboarding (scanning a whole shelf with AI vision) stays, but the app's everyday job is keeping an existing inventory true. Success means the inventory stays accurate with little effort, and anything can be found again.

## Positioning

The fast hands-on layer Homebox itself lacks: scan any code (asset tag, product barcode, location) and the app opens or acts on it; AI vision and barcode lookup fill in items; the companion prints its own Data Matrix asset tags on a Phomemo M110.

## Operating Context

- Asset tags are Data Matrix stickers (`a1281` → `001-281`), printed 20x10 mm on a Phomemo M110 from the browser.
- Input comes from the BLE scanner or the camera. Every core flow works with both.
- Task modes (move, add, edit, cleanup) take over scans while they run.
- Homebox is the system of record. The companion works only through its existing API.

## Capabilities and Constraints

- Vocabulary is fixed in `GLOSSARY.md` (asset tag ≠ product barcode, BLE scanner ≠ camera scan, upkeep ≠ onboarding).
- Every outcome must be reachable on both phone and desktop; scanning, the move task and onboarding are touch-only.
- No iPhone, no native app, no offline writes, no multi-user roles.
- Stack: SvelteKit (SPA, Svelte 5 runes), Tailwind CSS, lucide icons available but not binding.

## Brand Commitments

- Name: **Homebox Companion**. Unofficial; not affiliated with the Homebox project.
- Nothing else is binding: app icon, palette, type and icon set are all open to replacement.

## Evidence on Hand

- Real data lives in the user's Homebox instance. Prototypes use synthetic household items, labelled as such.
- Decided screen structures exist as throwaway prototypes on the `prototype/*` branches (home, quick-add, item page, scanning and move task, Cleanup, onboarding, location page).

## Product Principles

1. Scanning is the fastest path to anything; the UI follows the code that was scanned.
2. Upkeep over onboarding: the everyday small change matters more than the big import.
3. Every step is undoable or confirmed; nothing destructive happens silently.
4. One person's tool: direct, plain, no ceremony, and not techy (no terminal, neon or hacker look).

## Accessibility & Inclusion

Must read well in dim light (basement, cupboards) and be usable one-handed with large touch targets.
