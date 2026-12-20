#!/usr/bin/env python3
"""Playwright checks Orca's browser cannot do: first-paint theme, Web Bluetooth, a stub printer.

Run with Playwright pulled in on the fly (Chromium from ~/.cache/ms-playwright):
  uv run --no-sync --with playwright python scripts/live/pw.py first-paint http://127.0.0.1:8190
  uv run --no-sync --with playwright python scripts/live/pw.py page http://127.0.0.1:8190 /browse \
      --preset touch390 --theme day --login --ble --shot /path/to/shot.png

first-paint: for each (system scheme, saved theme) pair, records data-theme and the body
background when <body> is inserted, at DOMContentLoaded and at first frame. They must already
be final at body-inserted, or the page flashes the wrong theme.

page: opens one path at a device preset (touch presets give `pointer: coarse`), optionally
logged in as the seeded user, with a stubbed navigator.bluetooth (--ble) or the stub M110
printer from printer-stub.js (--printer serial|none), then prints the audit.mjs result and saves
a screenshot.
"""

import argparse
import glob
import json
import subprocess
from pathlib import Path

import httpx
from playwright.sync_api import Browser, sync_playwright  # ty: ignore[unresolved-import]

HERE = Path(__file__).resolve().parent
PRESETS = {
    "touch390": {
        "viewport": {"width": 390, "height": 844},
        "has_touch": True,
        "is_mobile": True,
        "device_scale_factor": 2,
    },
    "touch1280": {"viewport": {"width": 1280, "height": 800}, "has_touch": True, "is_mobile": True},
    "mouse800": {"viewport": {"width": 800, "height": 900}},
    "mouse1440": {"viewport": {"width": 1440, "height": 900}},
}
FIRST_PAINT = """
window.__rec = [];
const rec = (tag) => window.__rec.push(tag + ':' + document.documentElement.dataset.theme + ':' +
  (document.body ? getComputedStyle(document.body).backgroundColor : 'nobody'));
new MutationObserver((m, o) => { if (document.body) { rec('body-inserted'); o.disconnect(); } })
  .observe(document, { childList: true, subtree: true });
requestAnimationFrame(() => rec('first-raf'));
document.addEventListener('DOMContentLoaded', () => rec('dcl'));
"""
BLE_STUB = (
    "Object.defineProperty(navigator, 'bluetooth', {configurable: true, value: {"
    "requestDevice: async () => { throw new Error('stub'); }, getAvailability: async () => true,"
    "addEventListener() {}, removeEventListener() {}}});"
)


def launch(p) -> Browser:
    # Use the newest cached Chromium: the pip playwright may expect a revision that isn't downloaded.
    exes = sorted(glob.glob(str(Path.home() / ".cache/ms-playwright/chromium-*/chrome-linux*/chrome")))
    return p.chromium.launch(executable_path=exes[-1] if exes else None)


def first_paint(base: str) -> None:
    out = {}
    with sync_playwright() as p:
        b = launch(p)
        for scheme, saved in [("dark", "day"), ("light", "night"), ("light", None), ("dark", None)]:
            ctx = b.new_context(color_scheme=scheme, **PRESETS["touch390"])
            ctx.add_init_script(FIRST_PAINT)
            pg = ctx.new_page()
            pg.goto(f"{base}/login")
            pg.evaluate("s => s ? localStorage.setItem('hbc-theme', s) : localStorage.removeItem('hbc-theme')", saved)
            pg.reload()
            pg.wait_for_timeout(800)
            out[f"system={scheme} saved={saved}"] = pg.evaluate(
                "() => ({rec: window.__rec, final: document.documentElement.dataset.theme,"
                " themeColor: document.querySelector('meta[name=theme-color]')?.content})"
            )
            ctx.close()
        b.close()
    print(json.dumps(out, indent=1))


def page(args: argparse.Namespace) -> None:
    init = ""
    if args.ble:
        init += BLE_STUB
    if args.printer:
        init += f"localStorage.setItem('__printerStub', {json.dumps(args.printer)});"
        init += (HERE / "printer-stub.js").read_text()
    if args.theme:
        init += f"localStorage.setItem('hbc-theme', {json.dumps(args.theme)});"
    if args.login:
        email, password = args.login.split(":", 1)
        r = httpx.post(f"{args.base}/api/login", json={"username": email, "password": password}, timeout=30)
        r.raise_for_status()
        d = r.json()
        exp = d.get("expires_at") or d.get("expiresAt") or "2030-01-01T00:00:00Z"
        init += (
            f"localStorage.setItem('hbc_token', {json.dumps(d['token'])});"
            f"localStorage.setItem('hbc_token_expires', {json.dumps(exp)});"
            f"localStorage.setItem('hbc_user_email', {json.dumps(email)});"
        )
    audit = subprocess.run(["node", str(HERE / "audit.mjs")], check=True, capture_output=True, text=True).stdout
    with sync_playwright() as p:
        b = launch(p)
        ctx = b.new_context(**PRESETS[args.preset])
        if init:
            ctx.add_init_script(init)
        pg = ctx.new_page()
        pg.goto(args.base + args.path)
        pg.wait_for_timeout(args.wait)
        print(pg.evaluate(audit))
        if args.shot:
            pg.screenshot(path=args.shot, full_page=args.full)
            print(args.shot)
        b.close()


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    fp = sub.add_parser("first-paint")
    fp.add_argument("base", help="app URL, e.g. http://127.0.0.1:8190")
    pp = sub.add_parser("page")
    pp.add_argument("base")
    pp.add_argument("path", nargs="?", default="/")
    pp.add_argument("--preset", choices=PRESETS, default="touch390")
    pp.add_argument("--theme", choices=["night", "day"])
    seeded = "reviewer@example.com:reviewer-pass-123"
    pp.add_argument("--login", nargs="?", const=seeded, help="EMAIL:PASSWORD (default: seeded user)")
    pp.add_argument("--ble", action="store_true", help="stub navigator.bluetooth")
    pp.add_argument("--printer", choices=["serial", "none"], help="load printer-stub.js in this mode")
    pp.add_argument("--wait", type=int, default=2500, help="ms to wait after load")
    pp.add_argument("--shot", help="screenshot path")
    pp.add_argument("--full", action="store_true", help="full-page screenshot")
    args = ap.parse_args()
    first_paint(args.base) if args.cmd == "first-paint" else page(args)


if __name__ == "__main__":
    main()
