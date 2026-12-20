#!/usr/bin/env python3
"""Turn M110 jobs captured by printer-stub.js into PNGs and a one-line summary each.

  scripts/live/decode-jobs.py JOBS.json OUT_PREFIX

JOBS.json is the JSON list in window.__stubJobBytes (base64, one entry per job), e.g. from
`scripts/live/orca.sh <page> eval "JSON.stringify(window.__stubJobBytes)" > jobs.json`.
Writes OUT_PREFIX-<n>.png (each dot scaled 4x) and prints the speed, density and media
commands, raster size, footer and the inked x-range. Read the Data Matrix codes in the PNGs with
`uv run --no-sync --with zxing-cpp --with pillow python -c "import zxingcpp, PIL.Image, sys;
print([r.text for r in zxingcpp.read_barcodes(PIL.Image.open(sys.argv[1]))])" OUT_PREFIX-1.png`.
"""

import base64
import json
import struct
import sys
import zlib


def png(path: str, rows: list[list[int]], scale: int = 4) -> None:
    w, h = len(rows[0]), len(rows)
    raw = b""
    for row in rows:
        line = b"".join(bytes([0 if dot else 255]) * scale for dot in row)
        raw += (b"\x00" + line) * scale

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n")
        f.write(chunk(b"IHDR", struct.pack(">IIBBBBB", w * scale, h * scale, 8, 0, 0, 0, 0)))
        f.write(chunk(b"IDAT", zlib.compress(raw)))
        f.write(chunk(b"IEND", b""))


def main() -> None:
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    with open(sys.argv[1]) as f:
        jobs = json.load(f)
    for i, job in enumerate(jobs, 1):
        b = base64.b64decode(job)
        speed, density, media, header = b[0:4], b[4:8], b[8:11], b[11:19]
        width_bytes, height = header[4] | header[5] << 8, header[6] | header[7] << 8
        bitmap = b[19 : 19 + width_bytes * height]
        footer = b[19 + width_bytes * height :]
        rows = [
            [(bitmap[y * width_bytes + x // 8] >> (7 - x % 8)) & 1 for x in range(width_bytes * 8)]
            for y in range(height)
        ]
        inked = [x for x in range(width_bytes * 8) if any(row[x] for row in rows)]
        out = f"{sys.argv[2]}-{i}.png"
        png(out, rows)
        print(
            out,
            f"speed {speed.hex()} density {density.hex()} media {media.hex()}",
            f"raster {width_bytes}B x {height} footer {footer.hex()}",
            f"ink x {inked[0]}..{inked[-1]}" if inked else "no ink",
        )


if __name__ == "__main__":
    main()
