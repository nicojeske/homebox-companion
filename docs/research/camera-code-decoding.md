# Camera-scan decoding: Data Matrix, product barcodes, QR

Research for wayfinder ticket #2 (map #1). Question: how can the app decode
**Data Matrix** asset tags, **product barcodes** (EAN-13/EAN-8/UPC-A) and QR via
**camera scan** on Android Chromium and desktop browsers, and why does today's
camera scan miss Data Matrix? Also: what does the BCST-47 **BLE scanner** emit.

Note: the repo has no `GLOSSARY.md` yet; terms follow the ticket's usage.

## Short answer

1. Today's scanner misses Data Matrix because it never asks for it. `qr-scanner`
   requests only `qr_code` from the native `BarcodeDetector`, and its fallback
   worker is a QR-only decoder.
2. Android Chrome (with Google Play services) natively reads Data Matrix, EAN and
   QR. Desktop Chrome on Windows/Linux has no usable native detector in
   stock/Chromium builds; macOS and Chrome-branded Win/Linux builds are
   unreliable to depend on. Firefox has none.
3. Recommended: use `BarcodeDetector` as the fast path where
   `getSupportedFormats()` lists the needed formats, and fall back to a WASM
   decoder (`zxing-wasm`, via its `barcode-detector` ponyfill) everywhere else.
   Or simply always use the ponyfill for one code path. Both are MIT licensed
   and actively maintained.
4. Feed camera scans and BLE scanner input into the same `resolveScannedCode()`
   handler; but the raw-text shapes differ (see "BLE scanner" below).

## Why the current scan misses Data Matrix

- `frontend/package.json:51` depends on `"qr-scanner": "^1.4.2"`; the component
  is `frontend/src/lib/components/QrScanner.svelte` (instantiates `new QrScanner(...)`).
- qr-scanner source (`src/qr-scanner.ts`, nimiq/qr-scanner): the native path is
  `new BarcodeDetector({ formats: ['qr_code'] })` guarded by
  `(await BarcodeDetector.getSupportedFormats()).includes('qr_code')`. Anything
  else is never requested, so Data Matrix and EAN are ignored even on Android
  where the platform could read them.
- Fallback path: a Web Worker `qr-scanner-worker.min.js` (a QR-only decoder),
  used when `BarcodeDetector` is missing/unsupported/fails.
- Default scan region is a centered square of 2/3 of the smaller video side,
  downscaled to a 400 px canvas (`DEFAULT_CANVAS_SIZE = 400`), at up to 25
  scans/s. A small Data Matrix sticker is therefore also sampled at low
  resolution; relevant if a decoder is swapped but the region is kept.
- Latest `qr-scanner` is 1.4.2, published 2022-11-23 (npm registry): effectively
  unmaintained, and QR-only by design (MIT).
- Repo side: `frontend/src/lib/utils/scanCode.ts` parses text only; it expects
  `a{digits}`, `l{uuid}`, URLs or `NNN-NNN`. Nothing there is format-aware.

## BarcodeDetector: format support per platform

Spec and MDN:

- `BarcodeFormat` enum: `aztec, code_128, code_39, code_93, codabar,
  data_matrix, ean_13, ean_8, itf, pdf417, qr_code, upc_a, upc_e, unknown`
  (WICG Shape Detection spec, https://wicg.github.io/shape-detection-api/ ;
  MDN https://developer.mozilla.org/en-US/docs/Web/API/Barcode_Detection_API).
- Spec: "The list of supported BarcodeFormats is platform dependent"; call
  `BarcodeDetector.getSupportedFormats()` at runtime, and a listed format can
  still fail to detect in a given image.
- Secure context (HTTPS) only; available in Web Workers; MDN marks it
  experimental / not Baseline.

Chromium source (`services/shape_detection/`, main branch):

| Platform | Backend | Data Matrix / EAN / QR |
|---|---|---|
| Android | Java `BarcodeDetectionImpl` on `com.google.android.gms.vision.barcode` (Google Play services; disabled if Play services version < 19.7.42) | Yes. Provider lists AZTEC, CODE_128/39/93, CODABAR, DATA_MATRIX, EAN_13, EAN_8, ITF, PDF417, QR_CODE, UPC_A, UPC_E |
| macOS | Apple Vision | Yes, per Chrome docs sample output (note it lists no `upc_a`/`ean`-variant differences; check at runtime) |
| Windows / Linux / ChromeOS | `BUILD.gn`/`features.gni`: C++ impl (`barcode_detection_impl_chrome.cc`) only when `build_with_internal_shape_detection`, which is `is_chrome_branded && (is_chromeos \|\| is_linux \|\| is_win)`; otherwise a stub that logs "Platform not supported" | Branded Chrome only, and recent (2025 copyright headers); its format list includes DATA_MATRIX/EAN/QR. Stock Chromium/Brave/etc.: not supported |
| Firefox / Safari | none (MDN compat: limited availability) | No |

Chrome's own doc ("Shape detection", developer.chrome.com/docs/capabilities/shape-detection)
still says "available on macOS, ChromeOS, and Android; Google Play Services are
required on Android". It does not mention Windows/Linux; the 2025 internal
decoder path in source is not documented there. Treat desktop native support as
"may exist in branded Chrome, never assume", and always keep a WASM fallback.

Consequence: on the target Android phone `BarcodeDetector` with
`formats: ['data_matrix','ean_13','ean_8','upc_a','upc_e','qr_code']` should work
out of the box; desktop needs the WASM path. Unverified here: actual accuracy and
frame rate on the user's phone camera (no primary source measures it; test on device).

## JS/WASM decoders

| Option | Formats (read) | Licence | Size / notes | Maintenance (npm registry, 2026-12) |
|---|---|---|---|---|
| `zxing-wasm` 3.1.9 (Sec-ant; wraps zxing-cpp) | Data Matrix, EAN-13/8, UPC-A/E, QR (incl. Micro QR), many more | MIT wrapper; zxing-cpp Apache-2.0; zint BSD-3 (writer only) | `.wasm`: reader ~1.04 MiB, full ~1.46 MiB, writer ~636 KiB. Takes `ImageData`; options `formats`, `tryHarder`, `maxNumberOfSymbols`. WASM is fetched from jsDelivr by default; self-host via `prepareZXingModule({overrides:{locateFile}})` (matters for CSP/offline) | Published 2026-12-11 |
| `barcode-detector` 3.2.6 (Sec-ant) | `BarcodeDetector` API polyfill/ponyfill over zxing-wasm; Data Matrix, linear, QR etc. | MIT | `import { BarcodeDetector } from 'barcode-detector/ponyfill'` avoids touching globals. Plain polyfill registers only if no native `BarcodeDetector` exists, and does not add formats to a native one that lacks them, so use the ponyfill | Published 2026-12-11 |
| `qr-scanner` 1.4.2 (current) | QR only | MIT | small, but cannot be extended to Data Matrix | 2022-11-23, dormant |
| `@zxing/library` 0.23.0 (zxing-js) | README table lists Data Matrix | Apache-2.0 | pure JS, ~11.9 MB unpacked; README: "maintenance mode ... only bug fixes and minor enhancements" | 2026-04-29 |
| `html5-qrcode` 2.3.9 | wraps zxing-js / native detector | Apache-2.0 | UI-coupled | 2026-12-06 |
| `@undecaf/zbar-wasm` 0.11.0 | EAN/UPC/QR; **no Data Matrix** (ZBar does not decode it; from ZBar's own symbology list, not re-verified) | LGPL-2.1+ | | 2024-05-22 |

zxing-cpp (github.com/zxing-cpp/zxing-cpp): reads Data Matrix (ECC200), EAN/UPC,
QR (Model 2, Micro, rMQR); Apache-2.0, actively developed (3.2k commits). Its
README gives no Data Matrix-specific limits, so small/low-contrast sticker
performance must be tested.

Not verified from primary sources: speed and accuracy numbers on phone cameras,
and gzip-size of the JS wrapper (the unpacked npm sizes above are 296 kB for
`barcode-detector`, 3.56 MB for `zxing-wasm`, including all variants).

## Recommended design

- One `ScanDecoder` module: try `BarcodeDetector` with the needed formats if
  `getSupportedFormats()` includes them; else use `barcode-detector/ponyfill`.
  (Simplest: ponyfill only; native is a later optimisation.)
- Request only the formats needed (`data_matrix`, `ean_13`, `ean_8`, `upc_a`,
  `upc_e`, `qr_code`); the spec notes limiting formats improves performance.
- Self-host the reader-variant `.wasm` (~1 MiB, lazy-loaded) so the PWA works
  behind a strict CSP and without the CDN.
- Scan the full frame or a larger region than qr-scanner's 400 px 2/3 square;
  Data Matrix stickers are small. Keep a manual/photo-upload fallback (already
  in `QrScanner.svelte`).
- Output `{ format, rawValue }` and route through `resolveScannedCode()`. EAN/UPC
  rawValue is the digit string (a product barcode); today `parseScannedCode`
  returns `unknown` for it and `/scan` turns it into a text search.

## BCST-47 BLE scanner

Source: Inateck "BCST-47 Nano 160D" User Guide V7 (official PDF linked from
https://www.inateckoffice.com/pages/bcst-47-barcode-scanner-support-page).

- Specification table lists Data Matrix, QRCode, PDF-417, AztecCode, and
  EAN-13/EAN-8/UPC-A/UPC-E among supported symbologies. So the scanner reads
  Data Matrix; the 160D resolution is 3 mil.
- Modes: USB wired, 2.4 GHz receiver, Bluetooth HID (default; "Enter Setup ->
  Bluetooth HID -> Exit and Save"), trigger mode (default), consecutive and
  auto-sensing modes, an on-device Inventory Mode.
- The printed guide says nothing about symbology identifiers, per-symbology
  enable, prefix/suffix or terminator. It defers to the Inateck Office app / the
  detailed manual at download.inateck.com, and the support page lists a video
  "How to Add Prefix/Suffix" (no instructions in text). **Not verified:** whether
  the scanner emits AIM/symbology IDs or a default prefix/suffix; the detailed
  manual was not fetched (third-party mirrors returned 403).
- The app's `bleScanner.svelte.ts` does not use HID; it subscribes to GATT
  service `0000ff00-...` notify `0000ff01-...` (UUIDs from community
  reverse-engineering per the code comment) and frames each scan as
  `[control byte(s)] data 0x0A checksum`, stripping control bytes < 0x20. That
  yields the payload text only; **no symbology identifier is exposed**, so the
  app cannot distinguish Data Matrix from EAN from QR by format; it must infer
  from the text (as `parseScannedCode` already does: `a123123`, `NNN-NNN`, etc.).
- Handler design: both inputs reduce to a raw string. For camera scans keep the
  format as extra metadata; for BLE infer the kind from the text, treating an
  all-digit 8/12/13-char string with a valid EAN/UPC check digit as a product
  barcode. Asset-tag Data Matrix payloads must therefore stay in a form
  distinguishable from EAN digits (e.g. `a`-prefixed or `NNN-NNN`), which is
  already the case for the existing printed tags.

## Open items for a later ticket / device test

- Test Data Matrix decode rate on the real sticker sheet on the Android phone
  (native vs zxing-wasm) and on a desktop webcam.
- Obtain the detailed BCST-47 manual to confirm prefix/suffix and symbology-ID
  options (not required by the current BLE path).

## Sources

- MDN Barcode Detection API: https://developer.mozilla.org/en-US/docs/Web/API/Barcode_Detection_API
- WICG Shape Detection spec: https://github.com/WICG/shape-detection-api (index.bs)
- Chrome docs, shape detection: https://developer.chrome.com/docs/capabilities/shape-detection
- Chromium `services/shape_detection/`: `BUILD.gn`, `features.gni`,
  `android/java/.../BarcodeDetectionImpl.java`, `BarcodeDetectionProviderImpl.java`,
  `barcode_detection_impl_chrome.cc` (chromium.googlesource.com, main)
- qr-scanner source: https://github.com/nimiq/qr-scanner (src/qr-scanner.ts)
- zxing-wasm: https://github.com/Sec-ant/zxing-wasm ; barcode-detector: https://github.com/Sec-ant/barcode-detector
- zxing-cpp: https://github.com/zxing-cpp/zxing-cpp ; zxing-js: https://github.com/zxing-js/library
- npm registry metadata (versions, licences, dates) for the packages above
- Inateck BCST-47 User Guide V7 (PDF) via inateckoffice.com support page
