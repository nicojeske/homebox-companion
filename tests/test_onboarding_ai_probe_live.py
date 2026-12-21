"""Probe for onboarding's one-thing tiles and /correct splitting (spec #46, ticket #165), against a
real vision model. Findings are in the ticket comment; this file reproduces the numbers.

Run (key from the environment only, never a file):
    HBC_LLM_API_KEY=... HBC_LLM_MODEL=openrouter/openai/gpt-5-mini HBC_LLM_ALLOW_UNSAFE_MODELS=true \\
        uv run pytest -m live -s tests/test_onboarding_ai_probe_live.py

**Photos** are the repo's test assets (a bag of hinges, a bag of bearings, a shelf of soldering
supplies). There is only one real photo per bag, so the "extra angles" are crops of it
(label close-up, contents close-up), ordered so the photo that carries the readable label is NOT
first: a call that ignores later photos can't read the size/quantity. Every photo goes in at
1920 px, JPEG 80, about what the phone uploads.

**Calls** go through the library (``detect_items_from_bytes`` and the corrector), the same code
``/detect`` and ``/correct`` run, without the HTTP layer and Homebox.
"""

from __future__ import annotations

import io
import json
import time
from dataclasses import dataclass
from pathlib import Path

import pytest
from PIL import Image

from homebox_companion import detect_items_from_bytes
from homebox_companion.ai.images import encode_image_bytes_to_data_uri
from homebox_companion.tools.vision import corrector

pytestmark = pytest.mark.live

ASSETS = Path(__file__).parent / "assets"

Box = tuple[float, float, float, float]


@pytest.fixture(autouse=True)
def configure_llm(api_key: str, model: str, monkeypatch):
    from homebox_companion.core import config
    from homebox_companion.core.llm_router import invalidate_router

    monkeypatch.setenv("HBC_LLM_API_KEY", api_key)
    monkeypatch.setenv("HBC_LLM_MODEL", model)
    config.settings = config.Settings()
    invalidate_router()
    yield
    invalidate_router()


def _photo(asset: str, box: Box | None = None) -> bytes:
    """A photo (or a crop of it, as fractions left/top/right/bottom) as the phone would upload it."""
    img = Image.open(ASSETS / asset).convert("RGB")
    if box:
        w, h = img.size
        img = img.crop((int(box[0] * w), int(box[1] * h), int(box[2] * w), int(box[3] * h)))
    img.thumbnail((1920, 1920))
    out = io.BytesIO()
    img.save(out, "JPEG", quality=80)
    return out.getvalue()


HINGE_1 = "single_item_multi_image_1.jpg"  # bag of hinges with the label
HINGE_2 = "single_item_multi_image_2.jpg"  # the loose hinges
BEARING = "single_item_single_image.jpg"
SHELF = "multi_item_single_image.jpg"


@dataclass
class Tile:
    """One thing, its photos in tile order (label photo third on purpose) and what the AI must find."""

    name: str
    photos: list[bytes]
    keyword: str  # the name must contain it
    detail: str  # readable only on the label close-up (3rd photo)
    lookup: str  # what a barcode lookup would say (right)
    wrong_lookup: str  # and a lookup that doesn't fit the photos


def _tiles() -> list[Tile]:
    return [
        Tile(
            "hinges",
            [
                _photo(HINGE_2),
                _photo(HINGE_2, (0.25, 0.25, 0.7, 0.75)),
                _photo(HINGE_1, (0.42, 0.15, 0.7, 0.75)),
                _photo(HINGE_1, (0.3, 0.2, 0.5, 0.6)),
                _photo(HINGE_1),
            ],
            keyword="hinge",
            detail="90",
            lookup=(
                "A barcode lookup found this product: Title: 10pcs 90 Degree Hinges Wooden Box Zinc Alloy Hinge "
                "Folding Cabinet; Category: Hardware. Use the photos to confirm or correct it."
            ),
            wrong_lookup=(
                "A barcode lookup found this product: Title: Stainless Steel Cabinet Door Handle 128mm; "
                "Category: Hardware. Use the photos to confirm or correct it."
            ),
        ),
        Tile(
            "bearings",
            [
                _photo(BEARING, (0.15, 0.25, 0.45, 0.8)),
                _photo(BEARING, (0.12, 0.12, 0.82, 0.95)),
                _photo(BEARING, (0.43, 0.15, 0.7, 0.78)),
                _photo(BEARING, (0.15, 0.4, 0.4, 0.85)),
                _photo(BEARING),
            ],
            keyword="bearing",
            detail="6902",
            lookup=(
                "A barcode lookup found this product: Title: 6902-2RS 15x28x7mm Ball Bearing 10pcs; "
                "Category: Hardware. Use the photos to confirm or correct it."
            ),
            wrong_lookup=(
                "A barcode lookup found this product: Title: Silicone Sealant Tube 300ml; "
                "Category: Hardware. Use the photos to confirm or correct it."
            ),
        ),
    ]


def _blob(items) -> str:
    return json.dumps([i.model_dump(exclude_none=True) for i in items], ensure_ascii=False)


def _line(items) -> str:
    return " | ".join(f"{i.name} x{i.quantity} [{(i.description or '')[:70]}]" for i in items)


@pytest.mark.asyncio
async def test_one_thing_tile_photos_and_lookup() -> None:
    """single_item=True with 1, 3, 5 photos, with and without lookup context (plus a wrong lookup at 5)."""
    rows = []
    for tile in _tiles():
        configs = [(n, ctx) for n in (1, 3, 5) for ctx in ("none", "lookup")] + [(5, "wrong")]
        for n, ctx in configs:
            photos = tile.photos[:n]
            extra = {"none": None, "lookup": tile.lookup, "wrong": tile.wrong_lookup}[ctx]
            t0 = time.perf_counter()
            items = await detect_items_from_bytes(
                image_bytes=photos[0],
                single_item=True,
                extra_instructions=extra,
                extract_extended_fields=True,
                additional_images=[(p, "image/jpeg") for p in photos[1:]],
            )
            secs = time.perf_counter() - t0
            text = _blob(items).lower()
            rows.append(
                (
                    tile.name,
                    n,
                    ctx,
                    f"{secs:.1f}s",
                    len(items),
                    "name" if items and tile.keyword in items[0].name.lower() else "NAME?",
                    "detail" if tile.detail in text else "-",
                    _line(items),
                )
            )
            print(f"PROBE detect {rows[-1]}")
    print(
        "\n| tile | photos | context | time | items | name | label detail | answer |\n|---|---|---|---|---|---|---|---|"
    )
    for r in rows:
        print("| " + " | ".join(str(c) for c in r) + " |")
    assert all(r[4] >= 1 for r in rows)


async def _correct(photos: list[bytes], current: dict, note: str):
    """The corrector with `photos` instead of its one image (the close-ups ride along after the first)."""
    original = corrector.vision_completion

    async def with_photos(**kw):
        kw["image_data_uris"] = [encode_image_bytes_to_data_uri(p, "image/jpeg") for p in photos]
        return await original(**kw)

    corrector.vision_completion = with_photos
    try:
        t0 = time.perf_counter()
        items = await corrector.correct_item(
            image_data_uri=encode_image_bytes_to_data_uri(photos[0], "image/jpeg"),
            current_item=current,
            correction_instructions=note,
        )
        return items, time.perf_counter() - t0
    finally:
        corrector.vision_completion = original


@pytest.mark.asyncio
async def test_correct_splitting() -> None:
    """/correct on a one-photo card and on a card with close-ups, split notes and a non-split control."""
    shelf = _photo(SHELF)
    soldering = {"name": "Soldering supplies", "quantity": 1, "description": "Solder wire, tips and solder mask"}
    hinge = {"name": "Hinge", "quantity": 1, "description": "Metal hinge"}
    cases = [
        ("one photo", [shelf], soldering, "these are two items", 2),
        ("one photo", [shelf], soldering, "these are two different things, please split them", 2),
        ("one photo", [shelf], soldering, "two separate items: solder wire and soldering tips", 2),
        ("one photo", [_photo(HINGE_2)], hinge, "these are two hinges", 2),
        ("one photo", [shelf], soldering, "it is lead-free 0.8 mm solder", 1),
        # the card also carries close-ups (not sent by /correct today: it takes one image)
        (
            "close-ups",
            [shelf, _photo(SHELF, (0.25, 0.32, 0.45, 0.58)), _photo(SHELF, (0.05, 0.6, 0.3, 0.9))],
            soldering,
            "these are two items",
            2,
        ),
        (
            "close-ups",
            [shelf, _photo(SHELF, (0.25, 0.32, 0.45, 0.58)), _photo(SHELF, (0.05, 0.6, 0.3, 0.9))],
            soldering,
            "two separate items: solder wire and soldering tips",
            2,
        ),
        (
            "close-ups",
            [_photo(HINGE_2), _photo(HINGE_2, (0.25, 0.25, 0.47, 0.75)), _photo(HINGE_2, (0.55, 0.25, 0.7, 0.75))],
            hinge,
            "these are two hinges",
            2,
        ),
        (
            "close-ups",
            [shelf, _photo(SHELF, (0.25, 0.32, 0.45, 0.58)), _photo(SHELF, (0.05, 0.6, 0.3, 0.9))],
            soldering,
            "it is lead-free 0.8 mm solder",
            1,
        ),
    ]
    rows = []
    for kind, photos, current, note, want in cases:
        counts = []
        for _ in range(3):
            items, secs = await _correct(photos, current, note)
            counts.append(len(items))
            last = (items, secs)
        rows.append((kind, len(photos), note, want, counts, f"{last[1]:.1f}s", _line(last[0])))
        print(f"PROBE correct {rows[-1]}")
    print("\n| card | photos | note | expect | items in 3 runs | time | last answer |\n|---|---|---|---|---|---|---|")
    for r in rows:
        print("| " + " | ".join(str(c) for c in r) + " |")
    assert rows
