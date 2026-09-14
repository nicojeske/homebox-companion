#!/usr/bin/env python3
"""One-off maintenance script: park every Homebox location in a reserved asset-ID range.

Why this exists
----------------
Homebox stores items and locations in the same underlying `entities` table, and
its `POST /actions/ensure-asset-ids` action (which this app calls automatically
after creating items that still lack one, and which Homebox itself also runs
once on every server startup — see `ensureAssetIDs()` in the Homebox source)
assigns the *next available* sequential asset ID to *any* entity whose asset ID
is currently zero — with no filter for "is this actually an item". Locations
normally sit at asset ID zero forever (nothing ever gives them one), so they're
silently eligible for that sweep. Combined with the sweep's read-then-write
(no transaction/lock), a location can end up sharing a number with an item you
just created and already printed a label for.

This script sidesteps all of that by giving every location a permanent,
non-zero asset ID from a block you carve out and never hand to items (e.g.
999000-999999) — see `--start`/`--end`. Once a location's asset ID is non-zero,
Homebox's `entity.AssetID(0)` sweep query can never match it again, so it can
never again collide with an item, no matter how many times the sweep runs.

Usage
-----
    # Preview only (default) — prints what would change, writes nothing:
    uv run python scripts/reserve_location_asset_ids.py

    # Apply for real:
    uv run python scripts/reserve_location_asset_ids.py --apply

Auth/connection come from the same HBC_HOMEBOX_URL / HBC_HOMEBOX_API_KEY env
vars (or .env) the app itself uses. If you don't run in API-key mode, pass
--username/--password (or you'll be prompted).

Caveats
-------
- Assumes you'll never have >1,000 real items (so 999000-999999 never
  collides with a real item's auto-assigned ID). Pick a different --start if
  that's not true for you.
- A location whose asset ID is already non-zero but *outside* the chosen
  range is moved into the range too (so everything ends up consistent). Pass
  --leave-existing to skip those instead and only fill in ones at zero.
- This only fixes locations that exist *today*. A location created after you
  run this will start at zero again until the next ensure-asset-ids sweep (or
  a rerun of this script) picks it up.
"""

from __future__ import annotations

import argparse
import asyncio
import getpass
import sys
from typing import Any

sys.path.insert(0, "src")

from homebox_companion.core.config import settings  # noqa: E402
from homebox_companion.homebox.client import HomeboxClient  # noqa: E402


def _parse_asset_id(raw: str | None) -> int:
    """Mirror Homebox's own AssetID.UnmarshalJSON: strip quotes/dashes, parse as int.

    An empty string is Homebox's "unset" sentinel and round-trips as -1
    server-side, but for our purposes (deciding whether a location needs a
    new ID) we treat both "" and 0 as "needs one".
    """
    if not raw:
        return 0
    digits = raw.replace("-", "").strip()
    if not digits:
        return 0
    try:
        value = int(digits)
    except ValueError:
        return 0
    return value if value > 0 else 0


def _format_asset_id(value: int) -> str:
    """Format like Homebox's AssetID.String(): %03d-%03d on value/1000, value%1000."""
    high, low = divmod(value, 1000)
    return f"{high:03d}-{low:03d}"


def _build_update_payload(entity: dict[str, Any], new_asset_id: int) -> dict[str, Any]:
    """Round-trip a raw GET /entities/{id} response into a PUT-able EntityUpdate body.

    Homebox's entity update is a full replace (every field is unconditionally
    set from the request body), so we echo back the entity's current values
    for everything and only change assetId. Extra keys we include that aren't
    part of EntityUpdate (id, parent, tags, entityType, children, ...) are
    harmlessly ignored by Homebox's JSON decoding.
    """
    payload = dict(entity)
    payload["assetId"] = _format_asset_id(new_asset_id)

    parent = entity.get("parent")
    payload["parentId"] = parent.get("id") if parent else None

    tags = entity.get("tags") or []
    payload["tagIds"] = [t.get("id") for t in tags if t.get("id")]

    entity_type = entity.get("entityType")
    if entity_type and entity_type.get("id"):
        payload["entityTypeId"] = entity_type["id"]

    return payload


async def _resolve_token(client: HomeboxClient, args: argparse.Namespace) -> str:
    if settings.homebox_api_key.strip() and not args.username:
        return settings.homebox_api_key.strip()

    username = args.username or input("Homebox username/email: ").strip()
    password = args.password or getpass.getpass("Homebox password: ")
    login = await client.login(username, password)
    token = login.get("token")
    if not token:
        raise SystemExit("Login did not return a token.")
    return str(token)


async def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument(
        "--start", type=int, default=999000, help="First asset ID in the reserved block (default: 999000)"
    )
    parser.add_argument(
        "--end", type=int, default=999999, help="Last asset ID in the reserved block, inclusive (default: 999999)"
    )
    parser.add_argument(
        "--apply", action="store_true", help="Actually write changes (default: dry-run preview only)"
    )
    parser.add_argument(
        "--leave-existing",
        action="store_true",
        help="Don't move locations that already have a non-zero asset ID outside the range",
    )
    parser.add_argument(
        "--username", default=None, help="Homebox username/email (skip if HBC_HOMEBOX_API_KEY is set)"
    )
    parser.add_argument("--password", default=None, help="Homebox password (prompted if omitted and needed)")
    args = parser.parse_args()

    if args.start > args.end:
        raise SystemExit("--start must be <= --end")

    async with HomeboxClient() as client:
        token = await _resolve_token(client, args)

        locations = await client.list_locations(token)
        print(f"Found {len(locations)} location(s) at {client.base_url}\n")

        # Reserve numbers already correctly parked in-range so we don't reassign them.
        used_in_range: set[int] = set()
        for loc in locations:
            current = _parse_asset_id(loc.get("assetId"))
            if args.start <= current <= args.end:
                used_in_range.add(current)

        next_available = args.start
        plan: list[tuple[dict[str, Any], int]] = []

        for loc in sorted(locations, key=lambda location: location.get("name", "")):
            current = _parse_asset_id(loc.get("assetId"))
            in_range = args.start <= current <= args.end

            if in_range:
                continue  # already parked correctly, leave it alone
            if current != 0 and args.leave_existing:
                continue  # has some other real ID and caller asked not to touch those

            while next_available in used_in_range:
                next_available += 1
            if next_available > args.end:
                raise SystemExit(
                    f"Ran out of asset IDs in range {args.start}-{args.end} "
                    f"({len(locations)} locations, range holds {args.end - args.start + 1}). "
                    "Widen --start/--end."
                )

            used_in_range.add(next_available)
            plan.append((loc, next_available))
            next_available += 1

        if not plan:
            print("Nothing to do — every location is already parked in the reserved range.")
            return

        for loc, new_id in plan:
            old = loc.get("assetId") or "(none)"
            print(f"  {loc.get('name', '?'):40s}  {old:>10s} -> {_format_asset_id(new_id)}")

        print(f"\n{len(plan)} location(s) would be updated.")

        if not args.apply:
            print("\nDry run only — re-run with --apply to write these changes.")
            return

        print("\nApplying...")
        for loc, new_id in plan:
            full = await client.get_location(token, loc["id"])
            payload = _build_update_payload(full, new_id)
            response = await client.client.put(
                f"{client.base_url}/entities/{loc['id']}",
                headers=client._auth_headers(token, content_type="application/json"),  # noqa: SLF001
                json=payload,
            )
            client._ensure_success(response, f"Update location '{loc.get('name')}'")  # noqa: SLF001
            print(f"  updated {loc.get('name')} -> {_format_asset_id(new_id)}")

        print("\nDone.")


if __name__ == "__main__":
    asyncio.run(main())
