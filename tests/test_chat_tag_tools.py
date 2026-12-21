"""The chat tools ``update_tag`` and ``delete_tag`` go through the Tag service, like the Tag routes:
a name another Tag has is refused, a missing Tag is reported, and the Tool fails without the service."""

from __future__ import annotations

import asyncio
from typing import Any

from search_fakes import FakeHomebox

from homebox_companion.mcp.executor import ToolExecutor
from server.services.tag_tools import TagTools


def _home() -> FakeHomebox:
    home = FakeHomebox()
    home.add_tag("t1", "Cables")
    home.add_tag("t2", "Garden")
    return home


def _run(home: FakeHomebox, name: str, params: dict[str, Any], *, wired: bool = True):
    executor = ToolExecutor(home, tags=TagTools() if wired else None)  # ty: ignore[invalid-argument-type]
    return asyncio.run(executor.execute(name, params, "t"))


def test_a_rename_to_a_name_another_tag_has_is_refused_and_nothing_is_written() -> None:
    home = _home()

    result = _run(home, "update_tag", {"tag_id": "t2", "name": " cables "})

    assert not result.success
    assert "Cables" in (result.error or "")
    assert home.written == []


def test_a_rename_goes_through() -> None:
    home = _home()

    result = _run(home, "update_tag", {"tag_id": "t2", "name": "Yard"})

    assert result.success, result.error
    assert home.tags["t2"] == "Yard"


def test_deleting_an_unknown_tag_is_reported() -> None:
    result = _run(_home(), "delete_tag", {"tag_id": "nope"})

    assert not result.success
    assert "not found" in (result.error or "")


def test_the_tag_tools_fail_without_the_service() -> None:
    result = _run(_home(), "update_tag", {"tag_id": "t1", "name": "X"}, wired=False)

    assert not result.success
