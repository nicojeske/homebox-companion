"""The near-duplicate name rule (spec #45): Python twin of ``frontend/src/lib/utils/tagMatch.ts``.

The cases live in ``frontend/src/lib/utils/nearDuplicateCases.json`` and are shared with the
frontend's ``tagMatch.test.ts``, so the two rules cannot drift apart.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from homebox_companion.search.near_duplicates import is_near_duplicate, match_key, name_sets, names_linked

_CASES = json.loads(
    (Path(__file__).resolve().parents[1] / "frontend/src/lib/utils/nearDuplicateCases.json").read_text(encoding="utf-8")
)


@pytest.mark.parametrize("case", _CASES["matchKey"])
def test_match_key(case: dict) -> None:
    assert match_key(case["name"]) == case["key"]


@pytest.mark.parametrize("case", _CASES["nearDuplicate"])
def test_is_near_duplicate(case: dict) -> None:
    assert is_near_duplicate(case["a"], case["b"]) is case["near"]


@pytest.mark.parametrize("case", _CASES["linked"])
def test_names_linked_includes_equal_keys(case: dict) -> None:
    assert names_linked(case["a"], case["b"]) is case["linked"]


def test_name_sets_are_connected_components_of_the_link() -> None:
    names = {"1": "Garage", "2": "Garagee", "3": "garagee ", "4": "Kitchen", "5": "Kitchn", "6": "Attic"}
    assert name_sets(names) == [("1", "2", "3"), ("4", "5")]


def test_a_dismissed_pair_is_not_a_link_and_a_set_splits() -> None:
    names = {"1": "Garage", "2": "Garagee", "3": "Garagees"}
    assert name_sets(names) == [("1", "2", "3")]
    assert name_sets(names, dismissed={("1", "2"), ("1", "3")}) == [("2", "3")]
    assert name_sets({"1": "Garage", "2": "Garagee"}, dismissed={("1", "2")}) == []
