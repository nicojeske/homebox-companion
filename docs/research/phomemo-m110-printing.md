# Printing asset tags on a Phomemo M110 from the companion

Research for issue #12. Date of research: 2026-12-19. Nothing was printed and no connection was made to the printer; everything below comes from reading source code and docs.

Confidence labels: **High** = read in code/spec from more than one independent place, or from the browser's own source. **Medium** = read in one working open-source driver's code. **Low / single source** = one hobby project's claim, or inference. Anything marked **Unverified** needs a hands-on check before it is relied on.

## Verdict

**Feasible, and no server is needed, but the route depends on one fact about this particular unit.** The M110 family speaks one small ESC/POS-like byte stream, and it is a few dozen lines to generate. How the bytes reach the printer differs by variant:

- A plain **M110** takes the bytes over **BLE** (service `0xFF00`, write `0xFF02`), reachable from Web Bluetooth.
- An **M110C** (Bluetooth Classic variant, same body, same advertised-serial-style name `Q199...`) takes them **only over Classic SPP**; its BLE side accepts writes and silently drops them. One project measured exactly this on a unit that matches the user's facts (dual-mode, advertises as `Q199...`, HID advertised, SPP, bonding). The user's unit very likely is this kind.
- Reaching SPP from a browser means **Web Serial over Bluetooth RFCOMM**: desktop Chromium (Windows and macOS demonstrated, Linux plausible but unverified) and Android Chrome 137+ (shipped, device-dependent).

**Recommended route:** a `printerTransport` seam with two implementations, **Web Serial over RFCOMM first** (the route that matches the user's unit) and **Web Bluetooth `0xFF00`/`0xFF02` second** (only if a one-off probe shows the BLE side actually prints). Generate the bitmap in the browser (Data Matrix plus text on a canvas, thresholded to 1 bit), send it as one `GS v 0` raster. Do not build a server route. Before committing to either, run the two cheap probes listed under "Open risks".

## 1. Transport and protocol

### What is documented officially

Nothing. Phomemo's M110 download centre lists drivers and the app subscription only, no SDK, protocol document or command reference (phomemo.com/pages/download-center-m110, fetched 2026-12-19). Every protocol fact below is community reverse engineering. The `vivier/phomemo-tools` README says so itself: "All the information here has been reverse-engineered sniffing the bluetooth packets emitted by the Android application." **Confidence in the protocol: Medium-High**, because four independent code bases (below) use identical bytes and two of them were tested on real hardware by different people.

### Command set (M110, M110S, M120, M220 share it)

Read from `vivier/phomemo-tools` `cups/filter/rastertopm110.py` and the BLE flow in `mkuhlmann/pyphomemo` `protocol.py` and `transcriptionstream/phomymo` `src/web/printer.js` (`M110_CMD`, `printM110`). Same bytes in all three, plus `Tomaszu97/phomemo` `webserver/print.py` (`HEADER = 1b 4e 0d 01 1b 4e 04 0f 1f 11 0a`).

| Step | Bytes | Meaning |
|---|---|---|
| speed | `1b 4e 0d <n>` | `n` = 1 slow .. 5 fast (default 5) |
| density | `1b 4e 04 <n>` | `n` = 1 light .. 15 dark (tools default 10; Tomaszu97 uses 15) |
| media | `1f 11 <t>` | `0a` labels with gaps, `0b` continuous, `26` labels with black marks (the `26` value only in pyphomemo, one source) |
| raster | `1d 76 30 00 <wBytes LE16> <rows LE16> <bitmap>` | ESC/POS `GS v 0`, mode 0 |
| footer | `1f f0 05 00 1f f0 03 00` | end of job |

Bitmap framing: 1 bit per pixel, **MSB = leftmost pixel, bit set = black**, rows top to bottom, `wBytes = ceil(width/8)`, no per-row framing. One header carrying the full 16-bit row count (no block splitting) is what pyphomemo calls "the proven BLE flow". `wBytes` may be smaller than 48; a 40x30 mm label is 40 bytes x 240 rows (pyphomemo CLAUDE.md, neomura readme, the Web Serial gist all agree).

Status queries exist (`1f 11 08` battery, `07` firmware, `09` serial, `11` paper, `12` cover; answered as notifications / serial bytes) and a finished job is answered with `1a 0f 0c` (cancelled/rejected: `1a 0b b8`). Source: phomymo `ble.js` and louietyj fork. **Medium** (two projects).

### BLE flow (plain M110)

- Service `0000ff00-...`, write char `0000ff02-...` (write without response), notify char `0000ff03-...`. Identical in phomymo `constants.js` and pyphomemo `protocol.py`; the `jeffrafter/phomemo` Swift T02 driver also finds a single service `FF00` with write char `FF02` (T02 is a sibling model). **Medium**.
- The printer advertises `0000af30-...` (as the user's `bluetoothctl` shows). Nothing in any driver treats `AF30` as the data service; the T02 in the Swift project likewise advertises `AF30` while its GATT service is `FF00`. So `AF30` is most likely only the advertised marker and `FF00` the real service. **Medium; unverified on this unit.** A Web Bluetooth page must list `FF00` in `optionalServices` regardless, or `getPrimaryService` throws.
- Send order matters: speed, density, media as three separate writes with about 30 ms between, then the raster header as its own write, then the bitmap in **128-byte chunks with a 20 ms gap**, then 300 ms, then the footer. pyphomemo's CLAUDE.md: merging it all into one uniformly chunked stream "makes the printer flash and discard the job". **Medium** (phomymo and pyphomemo agree; phomymo is a browser app, pyphomemo uses `bleak`).
- Do not start the next job until the printer reports `1a 0f 0c` (or a timeout of roughly `rows/150 s + 1.5 s`); otherwise the raster parser desynchronises and the printer feeds without printing (phomymo `printM110` comment). Also a status query written while a job streams "lands inside the raster and shifts every following row" (louietyj fork README): queue all writes through one lock. **Medium / single source for the second point.**
- Notifications on `FF03` may need an encrypted link. In the Swift T02 project, writes work unpaired, notifications fail with "Encryption is insufficient" until paired. In the louietyj fork an unpaired M110 link dropped about 28.8 s after opening (likely an unanswered security request), worked around by reconnecting before each job; pairing at OS level removes the limit but then that device "holds the printer". **Single source for the 28.8 s claim.**

### Classic SPP flow (M110C-type units, and any M110 over RFCOMM)

- The job bytes are the same stream, written to an RFCOMM channel. `vivier/phomemo-tools` documents `rfcomm connect` plus writing to the device node; `Tomaszu97/phomemo` does it from Python with `socket.AF_BLUETOOTH ... BTPROTO_RFCOMM`; the Web Serial gist and the louietyj fork do it from a browser. **High** that the bytes are the same.
- Baud rate is meaningless over Bluetooth RFCOMM; the gist uses 128000, the fork 115200. Neither is a real constraint.
- The whole bitmap was sent as one write in the gist (no chunking needed over RFCOMM; flow control is the RFCOMM stack's). After the job, drain the port: the printer answers `1a 0f 0c`. On macOS the gist found closing the port immediately after writing prevents printing; wait for the status byte.

### Open-source implementations

| Project | What | Language | Licence | Maturity / trust |
|---|---|---|---|---|
| `vivier/phomemo-tools` (commit `ea0cfd3`, 2026-11-23) | CUPS driver; M02, M110, M120, M220, M221, T02, M832; the origin of the command bytes | Python | GPL-3.0 | Most-cited; reverse engineered from the official Android app. Read `rastertopm110.py` directly. |
| `mkuhlmann/pyphomemo` (`09617e3`, 2026-06-01) | BLE CLI, FastAPI server and library for the M110 | Python, `bleak` | MIT | Young, no tests ("There is no test suite yet"), derived from the two projects here; useful as a clean statement of the BLE flow. |
| `transcriptionstream/phomymo` (`16297c4`, 2026-12-08) | Browser label designer, Web Bluetooth and WebUSB, M110 profile, multi-label rolls | JS | README says MIT, `package.json` says ISC, **no LICENSE file in the repo** | Closest to what the companion needs. Licence ambiguity means copy ideas, not code. |
| `louietyj/phomymo` (fork, `cf39f06`, 2026-11-01) | Adds Web Serial over RFCOMM, M110C notes, Data Matrix via bwip-js | JS | ISC in `package.json`, no LICENSE file | One person's measurements on two units; the only source for the M110C behaviour. |
| `hakarune/phomymo-android` (`2edabf0`, 2026-11-13) | Capacitor wrapper | JS | MIT | States it is not verified on real hardware. |
| bdm-k Web Serial gist | Image print over Web Serial on the M110 | TypeScript | not stated | Reports working on macOS Sonoma / Chrome 125 and Windows 11 / Chrome 126. |
| `Tomaszu97/phomemo` | Flask text printer over RFCOMM | Python | GPL-3.0 | Small; confirms RFCOMM socket route. |
| `neomura/png-to-phomemo-m110` | PNG to raw M110 stream (serial) | TS | MIT | Notes "the unit appears to be 203DPI", 40x30 mm labels is about 320x240. |

Because the protocol is five tiny constants and a bitmap, **write the encoder fresh (about 60 lines)** rather than vendoring any of these; that sidesteps the GPL and the missing-LICENSE problems.

## 2. Browser route

### Web Bluetooth (BLE)

- **Android Chrome:** shipped, no flag. **Windows, macOS, ChromeOS:** shipped. **Linux Chromium/Chrome:** still behind a flag. Chromium's own `runtime_enabled_features.json5` (main, read 2026-12-19) lists `WebBluetooth` as `stable` for Android, ChromeOS, iOS, Mac, Win and `default: "experimental"`, which is Linux; the user must enable `chrome://flags/#enable-experimental-web-platform-features`. MDN data agrees ("Linux support is not enabled by default"). `getDevices()` and `watchAdvertisements()` are also still `experimental` everywhere. **High.**
- Secure context and a user gesture for `requestDevice()` are required; same as the existing scanner. **High.**
- `FF00`, `FF02`, `FF03` and `AF30` are **not** on the Web Bluetooth GATT blocklist (checked `gatt_blocklist.txt`; only FIDO `fffd`/`fff9` and some DFU/OTA services in that range). The printer's advertised HID service `0x1812` is blocklisted, but that only matters if the page requested it. **High.**
- Chromium's `content/browser/bluetooth/README.md`: macOS and Android pair transparently when a read or write needs it; "Other OS's (like Windows and Linux/BlueZ) need to explicitly pair when a read/write fails due to an authentication error". So on Linux and Windows the printer may need OS-level LE pairing first. **High** for the statement, **Unverified** for what this unit does.
- Dual-mode unit with the classic side already bonded: LE connection from Chrome is a separate link and is not blocked by the classic bond in principle; but BlueZ may route an address-only connect to the classic profile. pyphomemo reports exactly that on reconnect ("an immediate reconnect by bare MAC makes BlueZ fall back to the classic profile (`br-connection-profile-unavailable`)"). Chrome picks the transport itself from the LE advertisement, so this is likely a non-issue, but **Unverified**.
- **The decisive caveat:** on a unit like the user's (louietyj M110C notes) "its BLE side has the same `ff00` service as the M110 and accepts writes, but silently drops them, and subscribing to `ff03` fails with Insufficient Authentication, paired or not." **Single source** (one person, one unit, 2026-10-21), but the unit's fingerprint matches the user's facts closely, so treat it as the likely case until the probe says otherwise. Note the name prefix does **not** discriminate: the same author's working BLE M110 is `Q468...`, while `Q199...` is the M110C and pyphomemo calls `Q199E...` a typical M110 name. Do not branch on the name.

### Web Serial over Bluetooth RFCOMM (SPP)

- Chrome desktop 117+ can list paired Classic serial ports: `navigator.serial.requestPort({ filters: [{ bluetoothServiceClassId: '00001101-0000-1000-8000-00805f9b34fb' }], allowedBluetoothServiceClassIds: [...] })`; devices "must be paired Bluetooth Classic devices" (developer.chrome.com/blog/serial-over-bluetooth). **High.**
- **Android Chrome 137** shipped Web Serial over Bluetooth RFCOMM ("Will ship enabled for all users", blink-dev Intent to Ship; Android WebView excluded). The connected/disconnected events are not fully supported there. **High** for the shipping; the louietyj fork reports it working on a Pixel 11 Pro (Android 17, Chrome 155) and cites a Chromium issue (575560143, behind a login, not read) saying phones without the newer Android Serial system service may list no RFCOMM ports. **Single source / Unverified on the user's phone.**
- Linux: the Bluetooth serial enumerator is compiled into `services/device/serial` for Linux, ChromeOS, Windows, macOS and Android (`BUILD.gn`), and Web Serial is stable on all desktops with no flag. Whether BlueZ opens the RFCOMM channel for an SPP device without a profile handler (the `ProfileUnavailable` seen in `bluetoothctl`) is **Unverified**; Windows and macOS are demonstrated (gist, fork).
- Pairing: the printer needs an OS-level Classic pairing, which on this unit already exists with the Linux desktop. The fork reports the printer holds **only one** pairing; a second device cannot pair until the first removes it. **Single source.** Practical consequence: using it from both Android and the desktop means un-pairing and re-pairing in between.

### Scanner plus printer at once

The BCST-47 BLE scanner uses Web Bluetooth GATT (`frontend/src/lib/services/bleScanner.svelte.ts`: `requestDevice` with `namePrefix` filters `HPRT`/`BCST`/`Inateck`, service `0000ff00-...`, notify char `0000ff01-...`). Observations:

- The scanner filter will **not** match the printer (it is named `Q199...`), so printing needs its own `requestDevice` with its own picker; no shared state to conflict with.
- Both the scanner and the BLE printer service use UUID `0xFF00` but on different devices; Web Bluetooth scopes services per device, so no clash.
- With the **Web Serial route the printer is not a GATT connection at all**, so there is no two-GATT-connections question. Concurrent BLE (scanner) plus Classic (printer) on one phone is normal for Android's stack, but not tested by any source. **Medium (inference).**
- Two simultaneous Web Bluetooth GATT connections would be allowed by the API; Chrome's docs only warn "Reading and writing to Bluetooth characteristics in parallel may raise errors depending on the platform". Not tested with a scanner in notify mode. **Unverified.**

## 3. Server route

Possible only when the server is within Bluetooth range of the printer, and only on Linux hosts with BlueZ. Two ways:

- **RFCOMM from Python, stdlib only:** `socket.socket(AF_BLUETOOTH, SOCK_STREAM, BTPROTO_RFCOMM).connect((addr, channel))` (as `Tomaszu97/phomemo` does; channel from SDP, often 1). Needs the printer bonded to the host's adapter. **Medium.**
- **BLE via `bleak`** (MIT, needs BlueZ >= 5.55 on Linux per its README); pyphomemo is a worked example. Only useful for plain M110 units.
- **Docker:** the image is `python:3.14-slim` with a non-root user and `docker-compose.yml` publishes only port 8000. To reach host Bluetooth it would need host D-Bus access (bleak) or an unprivileged-but-permitted Bluetooth socket plus a bonded device on the host. Exact flags (`network_mode: host`, `/var/run/dbus` mount, `cap_add`) are **Unverified**; no source covers the containerised case.
- Why it is worse here: the server usually runs on a NAS or VM away from the user, so the "near the printer" condition fails; the user works from a phone at the shelf, so the browser is already next to the printer and the scanner; a server job also needs a queue, error reporting and a host Bluetooth setup that breaks the single-container deployment. It is better in one respect only: it bypasses Chrome's Linux flag and Android's serial-service dependency. **Recommendation: do not build it**; keep the bitmap generation in the browser, so a server printer could be added later by posting the same bytes.

## 4. Label geometry (20 x 10 mm, two across)

- Resolution **203 dpi = 8 dots/mm** (retailer spec listings and all drivers; neomura: "appears to be 203DPI"). Head width **384 dots = 48 bytes = 48 mm** (pyphomemo, phomymo `printers.json` `widthBytes: 48`, vivier). **High.** Phomemo's own site says the M110 series takes 20-50 mm label widths (search-result snippet of phomemo.com; the product page itself returned HTTP 429 when fetched, so **Medium**).
- One label is **160 x 80 dots**. Two across is 320 dots plus the gap between columns (typical 2 to 3 mm = 16 to 24 dots), so the paper strip is about 42 to 43 mm and sits inside the 48 mm head with about 5 to 6 mm spare. **Calculation, High; actual gap Unverified (measure the roll).**
- **Where the roll sits under the head is model-dependent.** phomymo's `printers.json` has M110 `alignment: center` and M110S `alignment: right` ("right-aligned roll"); vivier's driver centres the label on the head for the M221 and exposes a `HorizontalShift` option of +/-1 to 2 mm. So the left margin is either (384 - strip)/2 about 24 dots or 384 - strip about 48 dots, and the safe design is a **configurable x-offset with a calibration print**. **Medium; unverified for this unit.**
- **One print = one row of two labels.** The printer prints a raster of N rows and then (media `0x0a`) feeds to the next gap; it has no per-column control. The multi-label designer in phomymo does exactly this: one canvas `labelsAcross * labelWidth + (labelsAcross-1) * gap` wide, `totalRows = ceil(records / labelsAcross)`, empty zones stay blank. **Medium** (code read, not run).
- **Printing a single label of a pair:** you can leave one column white, but the white label has still passed under the head and the printer cannot be fed backwards (no source documents reverse feed). The blank label stays on the roll and is lost to the print queue (it can be peeled and used by hand). So **print in pairs**: batch tags and pair them up, and decide what to do with an odd last tag (print it alone and accept one wasted label, or hold it in a "waiting for a partner" queue). **Medium (inference from the protocol; no source tests this).**
- Feed to gap: with media `0x0a` the printer finds the next label start by gap sensing; the raster height should equal the label height (80 rows) so the head does not start printing in the gap. Calibration (a framed test row) is how every project handles misalignment. For black-mark or continuous media `0x26` / `0x0b` exist. **Medium.**
- What Phomemo's own app does for multi-column rolls: **not found** in any primary source. The community tools above are all that is documented.

## 5. Data Matrix on a 10 mm high label

### Symbol size (computed here, bwip-js 4.11.4)

| Payload | Symbol |
|---|---|
| `012345` (six digits) | 10 x 10 modules |
| `012-345` (printed form) | **12 x 12** |
| `a012345` (compact form) | **12 x 12** |
| `a-012-345` | 14 x 14 |

`parseScannedCode` (`frontend/src/lib/utils/scanCode.ts`) accepts URL, `a<digits>`, `l<uuid>` and the bare `NNN-NNN`; a bare digit run without dash is **not** treated as an asset ID. So 12 x 12 is the realistic size, and the six-digit 10 x 10 symbol would need a parser change. What payload the existing sheet tags encode is **not known** (question for the owner).

### Fit on the 160 x 80 dot label

- 12 x 12 modules at **5 dots (0.625 mm)** is 60 x 60 dots (7.5 mm), leaving 10 dots top and bottom; with a one-module quiet zone each side it is 70 dots, which fits. 6 dots per module (72 dots) leaves no room for quiet zone and margin, so **5 dots is the largest comfortable module**; 4 dots (0.5 mm, 48 dots) is the denser fallback.
- Under the code does not work: 80 dots minus a 48-dot symbol leaves about 3 mm for text.
- **Side by side:** symbol at the left (about 60 dots plus 10 to 12 for quiet zone and margin), leaving about 80 dots for `012-345`. Seven glyphs fit in about 80 dots at roughly 11 dots per glyph (about 2.5 mm tall); stacking as `012` over `-345` allows about 4 mm characters. Pick by test print.
- The M110 is a direct thermal head: render at **integer dots only** (no anti-aliasing; threshold the canvas to 1 bit; the louietyj fork does "whole-dot modules, one-module quiet zone"). Thermal dot gain swells black modules slightly; keep density mid-range (the gist used `0x06` of 15) rather than maximum. **Medium.**

### Readability

- **Camera (zxing-wasm):** the library reads Data Matrix (its README table: Data Matrix, read yes, write yes). zxing-wasm 3.1.9, MIT with Apache-2.0 zxing-cpp and BSD zint inside. A 0.5 to 0.625 mm module at 7.5 mm is comfortably within what phone cameras decode at arm's length (about 15 to 25 cm), **but no source tests this exact print**; treat as **Medium (inference)**.
- **BCST-47 handheld:** the Inateck user guide was not retrievable (HTTP 403) and no specification of minimum module size or symbologies was found. Because the user already scans pre-printed Data Matrix tags with it, the **best reference is the existing sheet tags: measure their module size** and match or exceed it. **Unverified.**
- Recommendation: before building UI, print one calibration strip (module sizes 4, 5 and 6 dots, with and without the text) and scan each with both devices.

### Rendering library

- **bwip-js 4.11.4** (MIT, last modified 2026-08-19): `bwipjs.raw({ bcid: 'datamatrix', text })` returns the module grid, which can be drawn at an exact dots-per-module scale onto a canvas. It is what the louietyj fork uses on a real M110 for Data Matrix (also forcing 20x20 for a GS1 case). It is large (about 1 MB; the fork lazy-loads it). **Medium** (works; one project).
- **zxing-wasm 3.1.9** already planned for camera decoding (issue #2) can also write Data Matrix (`writeBarcode` with `scale` = module size, `forceSquareDataMatrix`; returns SVG, UTF-8 art or a PNG blob), so no second library is needed if the writer bundle is acceptable. **Unverified:** not run here; module-exact output at `scale: 5` should be checked.
- Either way, render to a canvas at 1 CSS pixel = 1 printer dot, threshold at 0x80, pack MSB-first.

## Open risks (in order)

1. **Which M110 variant is this?** The facts match an M110C (Classic only). A **no-print probe** settles it: with a BLE debugger (nRF Connect on the phone, or `bluetoothctl` GATT menu on Linux), connect via LE, check that service `FF00` exists with char `FF02` writable, and try subscribing to `FF03`. "Insufficient Authentication" even when paired strongly implies the M110C. Writing `1f 11 08` (battery query) and seeing a notification would show BLE is live. Needs the printer, so not done here.
2. **Android Web Serial over Bluetooth on the user's phone.** Shipped in Chrome 137, but the only evidence of a working phone is one Pixel 11 Pro and an unread Chromium bug about devices without the new serial service. Test `navigator.serial.requestPort` with the SPP filter on the actual phone.
3. **Single pairing slot.** The printer reportedly pairs with one host at a time; the Phomemo app, the Linux desktop and the phone compete. Plan for "forget on one, pair on the other".
4. **Linux desktop:** Web Bluetooth needs a flag; Web Serial over BlueZ is not demonstrated. If the desktop is a must-have, test it early.
5. **Geometry unknowns:** actual column gap, roll alignment (centre vs right), and whether the printer feeds exactly one label per 80-row raster. Needs a calibration print; build the x-offset and a "print test frame" button.
6. **Odd tag counts** waste half a row; decide the batching rule.
7. **Licences:** do not vendor GPL-3 phomemo-tools code or the licence-less phomymo code; reimplement from the byte table above.

## Sources

Code read directly (cloned and read 2026-12-19): `vivier/phomemo-tools` (`cups/filter/rastertopm110.py`, README), `mkuhlmann/pyphomemo` (`protocol.py`, `models.py`, `CLAUDE.md`), `transcriptionstream/phomymo` (`src/web/ble.js`, `printer.js`, `constants.js`, `printers.json`, `canvas.js`, `app.js`), `louietyj/phomymo` (README, `src/web/serial.js`, `canvas.js`), `hakarune/phomymo-android` (README, NOTES), `Tomaszu97/phomemo` (`webserver/print.py`), `neomura/png-to-phomemo-m110` (readme), `jeffrafter/phomemo` (README, `phomemo.swift`). Gist: gist.github.com/bdm-k/fe903491a051251db688866b7d554065.

Specs and platform: developer.chrome.com/docs/capabilities/bluetooth, developer.chrome.com/blog/serial-over-bluetooth, developer.chrome.com/docs/capabilities/serial, blink-dev "Intent to Ship: Web serial over Bluetooth on Android" (Chrome 137), Chromium `third_party/blink/renderer/platform/runtime_enabled_features.json5`, `content/browser/bluetooth/README.md`, `services/device/serial/BUILD.gn`, WebBluetoothCG `gatt_blocklist.txt`, MDN browser-compat-data `api/Bluetooth.json`, bleak README, npm registry for bwip-js and zxing-wasm, phomemo.com M110 download centre.

Companion code and vocabulary: `frontend/src/lib/services/bleScanner.svelte.ts`, `frontend/src/lib/utils/scanCode.ts`, `frontend/src/lib/services/scanResolver.ts`, `Dockerfile`, `docker-compose.yml`, `GLOSSARY.md` (**Asset tag**, **Product barcode**, **BLE scanner**, **Camera scan**, **Unused tag**).
