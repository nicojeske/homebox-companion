"""The near-duplicate rule for names of Tags (and locations): the Python twin of the frontend's
``utils/tagMatch.ts`` (``matchKey`` / ``isNearDuplicate``). Both are tested against one case table,
``frontend/src/lib/utils/nearDuplicateCases.json``, so they cannot drift.

``is_near_duplicate`` is the picker's rule (equal keys are "the same name", not near). Cleanup's
Messy tags and Messy locations also link equal keys ("Power tools" and "power-tools"): ``linked``.
"""

from __future__ import annotations

import re

from rapidfuzz.distance import Levenshtein

__all__ = ["is_near_duplicate", "linked", "match_key"]

MAX_DISTANCE = 2
MIN_LENGTH_FOR_DISTANCE = 5

_PUNCTUATION = re.compile(r"[-_.,/&]")
_SPACES = re.compile(r"\s+")


def match_key(name: str) -> str:
    """Lower-case, punctuation (``- _ . , / &``) dropped, spaces removed: what names are compared by."""
    return _SPACES.sub(" ", _PUNCTUATION.sub("", name.lower())).strip().replace(" ", "")


def _plural_apart(a: str, b: str) -> bool:
    short, long = (a, b) if len(a) <= len(b) else (b, a)
    return len(short) >= 2 and long in (f"{short}s", f"{short}es")


def is_near_duplicate(a: str, b: str) -> bool:
    """Two different names close enough that one is probably the other (plural apart, or two edits
    on names of five or more letters)."""
    ka, kb = match_key(a), match_key(b)
    if not ka or not kb or ka == kb:
        return False
    if _plural_apart(ka, kb):
        return True
    return (
        len(ka) >= MIN_LENGTH_FOR_DISTANCE
        and len(kb) >= MIN_LENGTH_FOR_DISTANCE
        and Levenshtein.distance(ka, kb) <= MAX_DISTANCE
    )


def linked(a: str, b: str) -> bool:
    """Whether Cleanup puts two names in one set: equal keys or near duplicates."""
    ka, kb = match_key(a), match_key(b)
    return bool(ka) and (ka == kb or is_near_duplicate(a, b))
