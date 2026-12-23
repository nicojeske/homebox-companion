#!/usr/bin/env python3
"""Playwright checks Orca's browser cannot do: first-paint theme, the BLE scanner, the camera, a stub printer.

Run with Playwright pulled in on the fly (Chromium from ~/.cache/ms-playwright):
  uv run --no-sync --with playwright python scripts/live/pw.py first-paint http://127.0.0.1:8190
  uv run --no-sync --with playwright python scripts/live/pw.py page http://127.0.0.1:8190 /browse \
      --preset touch390 --theme day --login --ble --shot /path/to/shot.png
  ... pw.py page <app-url> /settings --login --scan a5 --scan a6 --gap 150 --shot burst.png
  ... pw.py page <app-url> / --login --camera a13 --click Scan --wait 6000
  ... pw.py serve <app-url> /browse --login --ble paired --port 9555   (run in the background)
  ... pw.py send --port 9555 "burst(['a5', 'a6', 'a7'], 150); print(toasts())"

first-paint: for each (system scheme, saved theme) pair, records data-theme and the body
background when <body> is inserted, at DOMContentLoaded and at first frame. They must already
be final at body-inserted, or the page flashes the wrong theme.

page: opens one path at a device preset (touch presets give `pointer: coarse`), optionally
logged in as the seeded user, clicks the --click buttons, sends the --scan codes, then prints
the audit.mjs result, the URL and every toast shown, and saves a screenshot.
  --ble [new|paired]  load ble-stub.js (a fake BCST-47; its header documents window.__ble).
                      new: no scanner set up; paired: remembered and handed back, so it is
                      connected on load. --scan implies paired
  --scan CODE         a scan from the scanner, repeatable, --gap ms apart (default 150)
  --camera SPEC       Chromium's fake camera shows a code: TEXT (Data Matrix), dm:|qr:|ean13:|
                      ean8:|upca:|upce:TEXT, a path to an image, or `blank` (grey). Codes are
                      drawn by bwip-js (a frontend devDependency) and framed into a y4m with
                      Pillow (a project dependency): no other tools needed
  --printer serial|none  load printer-stub.js in that mode

serve: the same page, kept open; `send` runs Python in it (exec, prints come back). In scope:
pg, ctx, scan(text), burst(codes, gap=150), ble(js) (evaluates `__ble.<js>`), click(name),
go(path), toasts() (since the last call), shot(path), audit(), shelf_card(location='Attic', card=1)
(walks Scan a shelf with the test photo and opens that card's sheet; needs a touch preset).
`send "exit()"` stops it. A failed send prints its <send> line, the error and Playwright's call log.
"""

import argparse
import contextlib
import glob
import io
import json
import subprocess
import sys
import tempfile
import traceback
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import httpx
from PIL import Image
from playwright.sync_api import Browser, sync_playwright  # ty: ignore[unresolved-import]

HERE = Path(__file__).resolve().parent
FRONTEND = HERE.parent.parent / "frontend"
TEST_PHOTO = HERE.parent.parent / ".live-env" / "test-photo.jpg"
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
# Every toast's text, in order, as window.__toasts.
TOAST_LOG = """
window.__toasts = [];
new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) {
  if (n.nodeType !== 1) continue;
  for (const a of n.matches('[role=alert]') ? [n] : n.querySelectorAll('[role=alert]'))
    window.__toasts.push(a.querySelector('p')?.textContent.trim() ?? a.textContent.trim());
} }).observe(document, { childList: true, subtree: true });
"""
# bwip-js aliases; the code is drawn at the largest whole-module scale that fits BOX px.
SYMBOLOGIES = {"dm": "datamatrix", "qr": "qrcode", "ean13": "ean13", "ean8": "ean8", "upca": "upca", "upce": "upce"}
BOX = 240
DRAW_CODE = """
import bwipjs from 'bwip-js/node';
import { writeFileSync } from 'node:fs';
const [out, bcid, text, box] = process.argv.slice(1);
const draw = (scale) => bwipjs.toBuffer({ bcid, text, scale, paddingwidth: 6, paddingheight: 6,
  backgroundcolor: 'FFFFFF' });
const one = await draw(1);
const scale = Math.max(1, Math.floor(Number(box) / Math.max(one.readUInt32BE(16), one.readUInt32BE(20))));
writeFileSync(out, await draw(scale));
"""


def launch(p, args: list[str] | None = None) -> Browser:
    # Use the newest cached Chromium: the pip playwright may expect a revision that isn't downloaded.
    exes = sorted(glob.glob(str(Path.home() / ".cache/ms-playwright/chromium-*/chrome-linux*/chrome")))
    return p.chromium.launch(executable_path=exes[-1] if exes else None, args=args or [])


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


def camera_feed(spec: str, workdir: Path) -> Path:
    """A one-frame 1280x720 y4m showing `spec` (see --camera) on grey, for --use-file-for-fake-video-capture."""
    frame = Image.new("RGB", (1280, 720), (128, 128, 128))
    if spec != "blank":
        if Path(spec).is_file():
            code = Image.open(spec).convert("RGB")
            code.thumbnail((BOX + 160, BOX + 160))
        else:
            alias, _, text = spec.partition(":")
            bcid = SYMBOLOGIES.get(alias)
            if not bcid or not text:
                bcid, text = "datamatrix", spec
            png = workdir / "code.png"
            subprocess.run(
                ["node", "--input-type=module", "-e", DRAW_CODE, str(png), bcid, text, str(BOX)],
                cwd=FRONTEND,
                check=True,
            )
            code = Image.open(png).convert("RGB")
        # A white label around the code: its quiet zone against the grey.
        label = Image.new("RGB", (code.width + 48, code.height + 48), (255, 255, 255))
        label.paste(code, (24, 24))
        frame.paste(label, ((1280 - label.width) // 2, (720 - label.height) // 2))
    y, cb, cr = frame.convert("YCbCr").split()
    half = (640, 360)
    data = (
        y.tobytes() + cb.resize(half, Image.Resampling.BOX).tobytes() + cr.resize(half, Image.Resampling.BOX).tobytes()
    )
    feed = workdir / "camera.y4m"
    feed.write_bytes(b"YUV4MPEG2 W1280 H720 F15:1 Ip A1:1 C420jpeg\nFRAME\n" + data)
    return feed


class Session:
    """One page opened with the `page` options, and the helpers `page` and `send` use."""

    def __init__(self, p, args: argparse.Namespace, workdir: Path):
        init = TOAST_LOG
        if args.printer:
            init += f"localStorage.setItem('__printerStub', {json.dumps(args.printer)});"
            init += (HERE / "printer-stub.js").read_text()
        ble = args.ble or ("paired" if getattr(args, "scan", None) else None)
        if ble == "paired":
            # Remembered by the app and handed back by the browser: the app reconnects on load.
            scanner = json.dumps({"id": "stub-bcst-47", "name": "BCST-47"})
            init += (
                "if (!sessionStorage.getItem('__blePaired')) { sessionStorage.setItem('__blePaired', '1');"
                "localStorage.setItem('__bleRemember', '1'); localStorage.setItem('__bleGranted', '1');"
                f"localStorage.setItem('hbc-ble-scanner', {json.dumps(scanner)}); }}"
            )
        if ble:
            init += (HERE / "ble-stub.js").read_text()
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
        flags, perms = [], []
        if args.camera:
            feed = camera_feed(args.camera, workdir)
            flags = [
                "--use-fake-ui-for-media-stream",
                "--use-fake-device-for-media-stream",
                f"--use-file-for-fake-video-capture={feed}",
            ]
            perms = ["camera"]
        self.base = args.base
        self.browser = launch(p, flags)
        self.ctx = self.browser.new_context(permissions=perms, **PRESETS[args.preset])
        self.ctx.add_init_script(init)
        self.pg = self.ctx.new_page()
        self.pg.goto(args.base + args.path)
        self.pg.wait_for_timeout(1500)
        if ble == "paired":
            self.pg.wait_for_function("() => window.__ble.state().notifying", timeout=15000)

    def scan(self, text: str) -> bool:
        return self.pg.evaluate("t => window.__ble.scan(t)", text)

    def burst(self, codes: list[str], gap: int = 150) -> int:
        return self.pg.evaluate("([c, g]) => window.__ble.burst(c, g)", [codes, gap])

    def ble(self, js: str):
        return self.pg.evaluate(f"() => window.__ble.{js}")

    def click(self, name: str) -> None:
        self.pg.get_by_role("button", name=name, exact=True).first.click()

    def go(self, path: str) -> None:
        """Client-side navigation (a full load would restart the app and drop the scanner link)."""
        click_link = (
            "p => { const a = document.createElement('a'); a.href = p; document.body.append(a);"
            " a.click(); a.remove(); }"
        )
        self.pg.evaluate(click_link, path)
        self.pg.wait_for_timeout(1000)

    def toasts(self) -> list[str]:
        return self.pg.evaluate("() => window.__toasts.splice(0)")

    def shot(self, path: str, full: bool = False) -> str:
        self.pg.screenshot(path=path, full_page=full)
        return path

    def audit(self) -> dict:
        js = subprocess.run(["node", str(HERE / "audit.mjs")], check=True, capture_output=True, text=True).stdout
        return json.loads(self.pg.evaluate(js))

    def shelf_card(self, location: str = "Attic", card: int = 1) -> str:
        """Scan a shelf in `location` with one tile (the test photo), Find items, open card `card`."""
        self.go("/shelf/location")
        self.click("Pick another location…")
        self.pg.get_by_role("dialog").get_by_text(location, exact=True).first.click()
        self.pg.wait_for_url("**/shelf/capture")
        self.pg.locator("input[type=file]:not([capture])").first.set_input_files(TEST_PHOTO)
        self.pg.get_by_role("button", name="Find items in 1 tile").click()
        self.pg.wait_for_url("**/shelf/review", timeout=30000)
        self.pg.get_by_role("button", name=f"Edit card {card}", exact=True).click()
        self.pg.get_by_role("dialog").wait_for()
        return self.pg.url


def page(args: argparse.Namespace) -> None:
    with sync_playwright() as p, tempfile.TemporaryDirectory() as tmp:
        s = Session(p, args, Path(tmp))
        for name in args.click:
            s.click(name)
            s.pg.wait_for_timeout(800)
        if args.scan:
            print(f"scans delivered: {s.burst(args.scan, args.gap)}/{len(args.scan)}")
        s.pg.wait_for_timeout(args.wait)
        print(json.dumps(s.audit()))
        print(json.dumps({"url": s.pg.url.removeprefix(args.base), "toasts": s.toasts()}))
        if args.shot:
            print(s.shot(args.shot, args.full))
        s.browser.close()


def _send_error(e: Exception) -> str:
    """A failed send, short: the <send> line, the error with Playwright's call log, no library frames."""
    frames = [f for f in traceback.extract_tb(e.__traceback__) if f.filename == "<send>"]
    where = f"<send> line {frames[-1].lineno}: " if frames else ""
    return f"{where}{type(e).__name__}: {str(e).strip()}\n"


def serve(args: argparse.Namespace) -> None:
    with sync_playwright() as p, tempfile.TemporaryDirectory() as tmp:
        s = Session(p, args, Path(tmp))
        helpers = ("scan", "burst", "ble", "click", "go", "toasts", "shot", "audit", "shelf_card")
        scope = {name: getattr(s, name) for name in helpers}
        scope |= {"pg": s.pg, "ctx": s.ctx, "json": json}

        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):
                code = self.rfile.read(int(self.headers["Content-Length"])).decode()
                out, stop = io.StringIO(), False
                try:
                    with contextlib.redirect_stdout(out):
                        exec(compile(code, "<send>", "exec"), scope)
                except SystemExit:
                    stop = True
                except Exception as e:
                    out.write(_send_error(e))
                self.send_response(200)
                self.end_headers()
                self.wfile.write(out.getvalue().encode())
                if stop:
                    raise SystemExit

            def log_message(self, format: str, *args) -> None:
                pass

        print(f"serving {args.base}{args.path} on port {args.port}", flush=True)
        with contextlib.suppress(SystemExit):
            HTTPServer(("127.0.0.1", args.port), Handler).serve_forever()
        s.browser.close()


def send(args: argparse.Namespace) -> None:
    code = sys.stdin.read() if args.code == "-" else args.code
    try:
        r = httpx.post(f"http://127.0.0.1:{args.port}/", content=code, timeout=None)
        print(r.text, end="")
    except httpx.RemoteProtocolError:
        print("stopped")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    fp = sub.add_parser("first-paint")
    fp.add_argument("base", help="app URL, e.g. http://127.0.0.1:8190")
    for cmd in ("page", "serve"):
        pp = sub.add_parser(cmd)
        pp.add_argument("base")
        pp.add_argument("path", nargs="?", default="/")
        pp.add_argument("--preset", choices=PRESETS, default="touch390")
        pp.add_argument("--theme", choices=["night", "day"])
        seeded = "reviewer@example.com:reviewer-pass-123"
        pp.add_argument("--login", nargs="?", const=seeded, help="EMAIL:PASSWORD (default: seeded user)")
        pp.add_argument("--ble", nargs="?", const="new", choices=["new", "paired"], help="load ble-stub.js")
        pp.add_argument("--camera", metavar="SPEC", help="fake camera showing a code or image")
        pp.add_argument("--printer", choices=["serial", "none"], help="load printer-stub.js in this mode")
        if cmd == "page":
            pp.add_argument("--click", action="append", default=[], metavar="NAME", help="click a button by name")
            pp.add_argument("--scan", action="append", default=[], metavar="CODE", help="a BLE scan (repeatable)")
            pp.add_argument("--gap", type=int, default=150, help="ms between --scan codes")
            pp.add_argument("--wait", type=int, default=2500, help="ms to wait before the audit")
            pp.add_argument("--shot", help="screenshot path")
            pp.add_argument("--full", action="store_true", help="full-page screenshot")
        else:
            pp.add_argument("--port", type=int, default=9555)
    sp = sub.add_parser("send")
    sp.add_argument("code", help="Python to run in the served page ('-' reads stdin)")
    sp.add_argument("--port", type=int, default=9555)
    args = ap.parse_args()
    {"first-paint": lambda: first_paint(args.base), "page": lambda: page(args), "serve": lambda: serve(args)}.get(
        args.cmd, lambda: send(args)
    )()


if __name__ == "__main__":
    main()
