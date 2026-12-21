"""The Borrower list (spec #40): seeding, ranking, the spelling rule, removal, and its endpoints."""

from __future__ import annotations

import asyncio
from pathlib import Path

from fastapi import FastAPI
from fastapi.testclient import TestClient

from server.services.borrowers import Borrowers


class _Clock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        self.now += 10
        return self.now


def _seed(values: list[str]):
    async def seed() -> list[str]:
        return values

    return seed


def _list(tmp_path: Path) -> tuple[Borrowers, _Clock]:
    clock = _Clock()
    return Borrowers(tmp_path / "borrowers.json", clock=clock), clock


def test_first_read_seeds_from_homebox_with_the_spelling_rule(tmp_path: Path) -> None:
    borrowers, _ = _list(tmp_path)
    raw = ["Jonas", "jonas", " Jonas ", "", "  ", "Ben  Meyer", "anna"]

    names = asyncio.run(borrowers.suggest("", _seed(raw)))

    assert names == ["anna", "Ben Meyer", "Jonas"]  # seeded: alphabetical, first spelling kept


def test_the_seed_is_read_once_and_survives_a_restart(tmp_path: Path) -> None:
    borrowers, _ = _list(tmp_path)
    asyncio.run(borrowers.suggest("", _seed(["Jonas"])))

    restarted = Borrowers(tmp_path / "borrowers.json")
    names = asyncio.run(restarted.suggest("", _seed(["Someone else"])))

    assert names == ["Jonas"]


def test_a_failing_seed_is_tried_again_and_nothing_is_stored(tmp_path: Path) -> None:
    borrowers, _ = _list(tmp_path)

    async def broken() -> list[str]:
        raise RuntimeError("Homebox is down")

    assert asyncio.run(borrowers.suggest("", broken)) == []
    assert not (tmp_path / "borrowers.json").exists()
    assert asyncio.run(borrowers.suggest("", _seed(["Jonas"]))) == ["Jonas"]


def test_used_names_rank_by_recency_before_seeded_ones(tmp_path: Path) -> None:
    borrowers, _ = _list(tmp_path)
    seed = _seed(["Zed", "Alice"])
    asyncio.run(borrowers.record("Ben", seed))
    asyncio.run(borrowers.record("Cara", seed))
    asyncio.run(borrowers.record("zed", seed))  # a seeded name used now moves up, spelling kept

    assert asyncio.run(borrowers.suggest("", seed)) == ["Zed", "Cara", "Ben", "Alice"]


def test_suggestions_contain_what_was_typed_ignoring_case(tmp_path: Path) -> None:
    borrowers, _ = _list(tmp_path)
    seed = _seed(["Jonas", "Joanna", "Ben"])

    assert asyncio.run(borrowers.suggest("JO", seed)) == ["Joanna", "Jonas"]
    assert asyncio.run(borrowers.suggest(" na ", seed)) == ["Joanna", "Jonas"]
    assert asyncio.run(borrowers.suggest("zzz", seed)) == []


def test_resolve_gives_the_known_spelling_or_the_trimmed_name(tmp_path: Path) -> None:
    borrowers, _ = _list(tmp_path)
    seed = _seed(["Jonas"])

    assert asyncio.run(borrowers.resolve("  jONAS ", seed)) == "Jonas"
    assert asyncio.run(borrowers.resolve("  New  Name ", seed)) == "New Name"


def test_names_match_by_casefold_not_just_lower_case(tmp_path: Path) -> None:
    borrowers, _ = _list(tmp_path)
    seed = _seed(["Frau Straße"])

    assert asyncio.run(borrowers.resolve("frau  STRASSE", seed)) == "Frau Straße"
    assert asyncio.run(borrowers.suggest("strasse", seed)) == ["Frau Straße"]


def test_remove_drops_the_name_for_good_even_a_seeded_one(tmp_path: Path) -> None:
    borrowers, _ = _list(tmp_path)
    seed = _seed(["Jonas", "Ben"])

    asyncio.run(borrowers.remove("jonas", seed))

    assert asyncio.run(Borrowers(tmp_path / "borrowers.json").suggest("", seed)) == ["Ben"]
    asyncio.run(borrowers.record("Jonas", seed))  # lending to it again brings it back
    assert asyncio.run(borrowers.suggest("", seed)) == ["Jonas", "Ben"]


def test_an_unreadable_file_is_seeded_again(tmp_path: Path) -> None:
    (tmp_path / "borrowers.json").write_text("{nope", encoding="utf-8")
    borrowers, _ = _list(tmp_path)

    assert asyncio.run(borrowers.suggest("", _seed(["Jonas"]))) == ["Jonas"]


def test_endpoints_suggest_and_remove(tmp_path: Path) -> None:
    from server.api import borrowers as module
    from server.dependencies import get_borrowers, get_client, get_token

    class _Client:
        async def get_field_values(self, token: str, field: str) -> list[str]:
            return ["Jonas", "Joanna", "Ben"]

    app = FastAPI()
    app.include_router(module.router)
    borrowers = Borrowers(tmp_path / "borrowers.json")
    app.dependency_overrides[get_borrowers] = lambda: borrowers
    app.dependency_overrides[get_client] = lambda: _Client()
    app.dependency_overrides[get_token] = lambda: "t"
    client = TestClient(app)

    assert client.get("/borrowers", params={"q": "jo"}).json() == {"names": ["Joanna", "Jonas"]}
    assert client.delete("/borrowers", params={"name": "Jonas"}).status_code == 204
    assert client.get("/borrowers").json() == {"names": ["Ben", "Joanna"]}
    assert client.delete("/borrowers").status_code == 422
