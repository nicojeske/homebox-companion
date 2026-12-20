---
version: 1
slug: "frontend-src-routes-layout-svelte"
primary_target: "frontend/src/routes/+layout.svelte"
related_targets: ["frontend/src/lib/prototype/visual-language/Catalogue.svelte"]
---

## Scope

The whole app shell and its screens (home, item, move task, scan). Mode: Operate. One person keeping a house's things in order, often in dim light, one hand busy with a BLE scanner.

## Direction contract

THESIS: The app is a card catalogue in a night drawer. Every thing is an index card with a typed catalogue number. It refuses the generic dark-indigo dashboard: no glow, no gradient, no KPI grid. Counts are written on an index card under its head line, with the card's subject above and its breakdown below (user-approved in round 3).

OWN-WORLD: Warm oak-black ground, flat dark card stock with a red rule under the head line and a rod notch on full cards, Courier Prime for what is typed onto a card (catalogue numbers, names, field values); Libre Franklin for UI, paths and counts. Brass is the one action and task colour; blue means lent or due, red means overdue or failure. Section headers are filled divider tabs, flush left, on a full-width ledge. Status is a rubber stamp.

STORY: The visitor sees what needs attention (Cleanup, Loans), starts a task in one tap, finds an item's card and place, and files items by scanning. Every scan is confirmed by the card being pulled or filed.

FIRST VIEWPORT: Home has the header with Add, search, the Needs attention tab over two cards (Cleanup count, Loans with an Overdue stamp), then the Shortcuts tab over one row of three tab dividers. The bottom tabs hold a brass Scan disc in the centre.

FORM: Card catalogue, position 4 on the re-rolled list, seed:39d82a09fdf46194. Signature interaction: on scan, the card pulls up out of the drawer; in a move task, scanned cards file behind the brass destination divider, each with Undo. Motion is short ease-out pulls and files plus a frame flash (green ok, red fail), all disabled under reduced motion.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Evidence

Prototype: branch prototype/visual-language, route /prototype-style?variant=C, component frontend/src/lib/prototype/visual-language/Catalogue.svelte.
