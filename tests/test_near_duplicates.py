"""The near-duplicate name rule, shared with the frontend twin (``tagMatch.ts``) by one case table."""

import json
from pathlib import Path

import pytest

from homebox_companion.search.near_duplicates import is_near_duplicate, linked, match_key

CASES = json.loads(
    (Path(__file__).parent.parent / "frontend/src/lib/utils/nearDuplicateCases.json").read_text(encoding="utf-8")
)


@pytest.mark.parametrize("case", CASES["matchKey"], ids=lambda c: c["name"])
def test_match_key(case):
    assert match_key(case["name"]) == case["key"]


@pytest.mark.parametrize("case", CASES["isNearDuplicate"], ids=lambda c: f"{c['a']}|{c['b']}")
def test_is_near_duplicate(case):
    assert is_near_duplicate(case["a"], case["b"]) is case["near"]
    assert is_near_duplicate(case["b"], case["a"]) is case["near"]


def test_linked_adds_equal_keys():
    assert linked("Power tools", "power-tools")
    assert linked("Cabels", "Cables")
    assert linked("Cables", "Cables ")
    assert not linked("", "")
    assert not linked("Garage", "Kitchen")
