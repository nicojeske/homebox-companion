# Asset ID ceiling at 999-000

Homebox gives every new entity, and at every server start every entity whose asset ID is 0, the number "highest + 1" across all items, locations and archived items. It does this even with `HBOX_OPTIONS_AUTO_INCREMENT_ASSET_ID=false`, because the startup sweep (`ensureAssetIDs`) ignores that option. Pre-printed asset tags count up from 000-001, so any automatic number in that range can take a tag that is still on the sheet. We therefore keep the highest asset ID in Homebox at 999-000 or above at all times: everything from 000-001 to 998-999 is a tag number, and every automatic asset ID lands at 999-000 or above. All locations already sit in 999-000 to 999-234, so they hold the ceiling up; the companion checks it on startup and warns in settings if it ever fails. Because of this split an item counts as **Tagged** exactly when its asset ID is in the tag range, so the companion stores no separate "tagged" marker, and it never writes a tag number at or above 999-000.

## Considered Options

- **Turn auto-increment off**: rejected, because Homebox's startup sweep still numbers every ID-less entity as highest + 1.
- **Register the printed sheet ranges and repair collisions**: rejected, because it only catches a collision after it happens and misses entities created in Homebox's own UI.
- **A companion-stored "tagged" marker** (decided earlier in "Which data-quality problems should the app surface, and where?"): dropped, because with the ceiling the number already says whether an item is tagged. Items that got a low automatic number before the ceiling existed look tagged until their tag's number is scanned and the in-use block moves the tag to the item that really carries it.

## Consequences

- Moving the ceiling means renumbering every location and every item that holds an automatic asset ID.
- The companion's call to `ensure-asset-ids` after creating items, the chat tool `ensure_asset_ids` and `scripts/reserve_location_asset_ids.py` are no longer needed.

## Amendment (2026-12-20)

- **When the ceiling is checked.** The server cannot read Homebox at start unless it has a Homebox credential of its own. With `HBC_HOMEBOX_API_KEY` set it checks at startup; otherwise the check first runs on the first printer-settings read after start. Every later printer-settings read checks again, so the warning in Settings > Printer always agrees with the Next tag number's hint.
- **Retired.** The companion's `ensure-asset-ids` call after creating items, the chat tool `ensure_asset_ids` and `scripts/reserve_location_asset_ids.py` are gone, and the live-env seed no longer calls `ensure-asset-ids`.

## Amendment (#213)

- **Warn in the flows, never block.** While the ceiling is missing, Add item and Scan a shelf say so where they print or submit, with a link to Settings > Printer.
- **Tag numbers first.** Submit all writes the cards that carry a tag number before the others, so an automatic number cannot take a tag already scanned for a later card.
- **Done goes by the session, not the number.** An item Scan a shelf added counts as tagged only when that session gave it a tag. While the ceiling is missing, Print tags there gives an item a new number even if it already holds one in the tag range.
