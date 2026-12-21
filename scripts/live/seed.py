#!/usr/bin/env python3
"""Seed a throwaway Homebox for live checks (called by up.sh).

Creates two users: one with nested locations and 11 items (some with a generated photo,
two with no location) and one with nothing. Also writes a capture test photo to --out.

Asset IDs: Homebox numbers each new entity highest + 1, so the seeded asset IDs stay far
below 999-000 and Settings > Printer shows the ceiling warning (ADR 0002). The items in
UNTAGGED get asset ID 0 afterwards (not Tagged), so Print tag on an untagged item can be
walked. Nothing calls ensure-asset-ids.
"""

import argparse
import io
import time
from pathlib import Path

import httpx
from PIL import Image, ImageDraw

USER = ("Reviewer", "reviewer@example.com", "reviewer-pass-123")
EMPTY_USER = ("Empty", "empty@example.com", "empty-pass-123")

# (name, location key or None, photo colour or None), oldest first: the last one is newest in Recently added.
ITEMS = [
    ("Cordless Drill Makita DDF485", "shelf", (180, 40, 40)),
    ("Socket Wrench Set 3/8in", "bench", None),
    ("Extension Cord 10m Orange", "garage", (230, 120, 20)),
    ("Chef Knife Victorinox 20cm", "drawer", (60, 60, 70)),
    ("Measuring Cups Stainless", "drawer", None),
    ("HDMI Cable 2m", "box", (20, 20, 20)),
    ("USB-C Charger Anker 65W", "box", None),
    ("Desk Lamp IKEA Forsa", "office", (40, 90, 160)),
    ("Loose Batteries AA", None, None),
    ("Mystery Adapter", None, (100, 150, 80)),
    ("Bike Pump Topeak", "garage", None),
]


# Items left with no asset ID (0): not Tagged, so the item page offers Print tag.
UNTAGGED = {"Socket Wrench Set 3/8in", "Loose Batteries AA"}


def clear_asset_id(c: httpx.Client, base: str, h: dict[str, str], entity_id: str) -> None:
    """Set an item's asset ID to 0. Homebox's PUT replaces the whole entity, so send it back whole."""
    e = c.get(f"{base}/entities/{entity_id}", headers=h).raise_for_status().json()
    body = {
        "name": e["name"],
        "description": e.get("description") or "",
        "quantity": e.get("quantity", 1),
        "assetId": "000-000",
        "parentId": (e.get("parent") or {}).get("id"),
        "tagIds": [],
        "insured": False,
        "archived": False,
        "fields": [],
    }
    c.put(f"{base}/entities/{entity_id}", headers=h, json=body).raise_for_status()


def photo(color: tuple[int, int, int], label: str) -> bytes:
    im = Image.new("RGB", (640, 480), color)
    d = ImageDraw.Draw(im)
    d.ellipse((200, 120, 440, 360), fill=(240, 240, 240))
    d.text((20, 20), label, fill=(0, 0, 0))
    buf = io.BytesIO()
    im.save(buf, "JPEG")
    return buf.getvalue()


def capture_photo() -> bytes:
    """A desk-ish scene for Capture; the fake LLM ignores the content anyway."""
    im = Image.new("RGB", (1200, 900), (205, 190, 165))
    d = ImageDraw.Draw(im)
    d.rectangle((120, 380, 520, 560), fill=(40, 110, 70))  # screwdriver body
    d.rectangle((520, 440, 760, 500), fill=(150, 150, 150))  # bit
    d.ellipse((780, 300, 1080, 600), fill=(235, 200, 40))  # tape measure
    d.ellipse((880, 400, 980, 500), fill=(30, 30, 30))
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=85)
    return buf.getvalue()


def login(c: httpx.Client, base: str, name: str, email: str, password: str) -> dict[str, str]:
    r = c.post(f"{base}/users/register", json={"name": name, "email": email, "password": password})
    if r.status_code >= 300 and "exists" not in r.text.lower():
        r.raise_for_status()
    r = c.post(f"{base}/users/login", data={"username": email, "password": password, "stayLoggedIn": True})
    r.raise_for_status()
    tok = r.json()["token"]
    return {"Authorization": tok if tok.startswith("Bearer") else f"Bearer {tok}"}


def entity_types(c: httpx.Client, base: str, h: dict[str, str]) -> tuple[str, str]:
    """(location type id, item type id). A freshly registered group has no Item type: create it."""
    types = c.get(f"{base}/entity-types", headers=h).raise_for_status().json()
    loc = next(t["id"] for t in types if t.get("isLocation"))
    item = next((t["id"] for t in types if not t.get("isLocation")), None)
    if item is None:
        r = c.post(f"{base}/entity-types", headers=h, json={"name": "Item", "isLocation": False})
        item = r.raise_for_status().json()["id"]
    return loc, item


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--homebox-url", required=True, help="e.g. http://127.0.0.1:7791")
    ap.add_argument("--out", type=Path, required=True, help="directory for test-photo.jpg")
    args = ap.parse_args()
    base = args.homebox_url.rstrip("/") + "/api/v1"
    c = httpx.Client(timeout=30)

    empty_h = login(c, base, *EMPTY_USER)
    entity_types(c, base, empty_h)

    h = login(c, base, *USER)
    loc_t, item_t = entity_types(c, base, h)

    # Registration already creates top-level defaults (Garage, Kitchen, Office, ...): reuse those.
    r = c.get(f"{base}/entities", headers=h, params={"isLocation": "true", "filterChildren": "true"})
    data = r.raise_for_status().json()
    top = {e["name"]: e["id"] for e in (data.get("items", data) if isinstance(data, dict) else data)}

    def loc(name: str, parent: str | None = None) -> str:
        if parent is None and name in top:
            return top[name]
        body = {"name": name, "description": "", "entityTypeId": loc_t}
        if parent:
            body["parentId"] = parent
        return c.post(f"{base}/entities", headers=h, json=body).raise_for_status().json()["id"]

    locs: dict[str, str] = {}
    locs["garage"] = loc("Garage")
    locs["bench"] = loc("Workbench", locs["garage"])
    locs["shelf"] = loc("Shelf A", locs["bench"])
    locs["kitchen"] = loc("Kitchen")
    locs["drawer"] = loc("Drawer 2", locs["kitchen"])
    locs["office"] = loc("Office")
    locs["box"] = loc("Cable box", locs["office"])

    for name, where, color in ITEMS:
        body = {"name": name, "quantity": 1, "description": "", "entityTypeId": item_t}
        if where:
            body["parentId"] = locs[where]
        iid = c.post(f"{base}/entities", headers=h, json=body).raise_for_status().json()["id"]
        if color:
            c.post(
                f"{base}/entities/{iid}/attachments",
                headers=h,
                files={"file": (f"{iid}.jpg", photo(color, name), "image/jpeg")},
                data={"type": "photo", "name": f"{name}.jpg", "primary": "true"},
            ).raise_for_status()
        if name in UNTAGGED:
            clear_asset_id(c, base, h, iid)
        time.sleep(1.1)  # distinct creation times keep Recently added's order stable

    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "test-photo.jpg").write_bytes(capture_photo())
    print(f"seeded {len(ITEMS)} items, {len(locs)} locations")


if __name__ == "__main__":
    main()
