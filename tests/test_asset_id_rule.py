"""The Asset ID rule (ADR 0002): which asset IDs are tag numbers, and how they print.

The cases live in ``frontend/src/lib/utils/assetIdCases.json`` and are shared with the
frontend's ``assetId.test.ts``, so the server's ``is_tagged`` and the frontend's
``isTagged`` cannot drift apart.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from server.services.asset_ids import asset_id_number, compact_asset_id, format_asset_id, is_tagged, stored_asset_id

_CASES = json.loads(
    (Path(__file__).resolve().parents[1] / "frontend/src/lib/utils/assetIdCases.json").read_text(encoding="utf-8")
)


@pytest.mark.parametrize(
    ("asset_id", "tagged"),
    [(case["assetId"], case["tagged"]) for case in _CASES["isTagged"]],
)
def test_is_tagged_exactly_in_the_tag_range(asset_id: int | str | None, tagged: bool) -> None:
    assert is_tagged(asset_id) is tagged


@pytest.mark.parametrize(
    ("asset_id", "dashed"),
    [(case["assetId"], case["dashed"]) for case in _CASES["format"]],
)
def test_format_asset_id_prints_the_dashed_form(asset_id: int, dashed: str) -> None:
    assert format_asset_id(asset_id) == dashed


@pytest.mark.parametrize(
    ("asset_id", "compact"),
    [(case["assetId"], case["compact"]) for case in _CASES["format"]],
)
def test_compact_asset_id_drops_leading_zeros(asset_id: int, compact: str) -> None:
    assert compact_asset_id(asset_id) == compact


@pytest.mark.parametrize(
    ("text", "number"),
    [(case["input"], case["number"]) for case in _CASES["number"]],
)
def test_asset_id_number_reads_the_same_shapes_as_the_frontend(text: str, number: int) -> None:
    assert asset_id_number(text) == number


@pytest.mark.parametrize(
    ("stored", "number"),
    [("000-044", 44), ("001-044", 1044), ("1000-005", 1_000_005), ("", 0), (None, 0), (44, 44), (-1, 0), ("junk", 0)],
)
def test_stored_asset_id_reads_homebox_readback_including_the_automatic_zone(stored: object, number: int) -> None:
    """Homebox prints 1,000,005 as "1000-005", which asset_id_number refuses (the shared case table)."""
    assert stored_asset_id(stored) == number
    if stored == "1000-005":
        assert asset_id_number("1000-005") == 0
