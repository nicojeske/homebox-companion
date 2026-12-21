"""Chat tools for item state (spec #40): lend_item, return_item, mark_gone, undo_gone, and state in item results."""

from __future__ import annotations

import asyncio
import tempfile
from datetime import date
from pathlib import Path
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from homebox_companion.chat.llm_client import LLMClient
from homebox_companion.mcp.executor import ToolExecutor
from homebox_companion.mcp.types import ToolPermission
from server.services.borrowers import Borrowers
from server.services.item_state_tools import ItemStateTools
from tests.test_item_state import LENT, _Homebox, _item, _texts

TODAY = date(2026, 12, 19)
STATE_TOOLS = ("lend_item", "return_item", "mark_gone", "undo_gone")


class _ChatHomebox(_Homebox):
    async def list_items(self, token: str, **kwargs: Any) -> dict[str, Any]:
        return {"items": [self.item], "page": 1, "pageSize": 50, "total": 1}


_BORROWERS: list[Borrowers] = []


@pytest.fixture(autouse=True)
def _borrower_list() -> Borrowers:
    _BORROWERS[:] = [Borrowers(Path(tempfile.mkdtemp()) / "borrowers.json")]
    return _BORROWERS[0]


def _executor(stub: _Homebox) -> ToolExecutor:
    """The executor as the app builds it: the item state service handed in by the server."""
    return ToolExecutor(stub, item_states=ItemStateTools(lambda: _BORROWERS[0]))  # ty: ignore[invalid-argument-type]


def _run(executor: ToolExecutor, name: str, params: dict[str, Any], today: date | None = TODAY):
    return asyncio.run(executor.execute(name, params, "t", today=today))


def _gone_item() -> dict[str, Any]:
    return {**_item(), "archived": True, "soldTo": "", "soldPrice": 0, "soldDate": ""}


# ---- registry, permissions, /api/mcp ------------------------------------------------------


def test_the_four_tools_are_write_tools_behind_approval() -> None:
    executor = _executor(_Homebox(_item()))

    for name in STATE_TOOLS:
        tool = executor.get_tool(name)
        assert tool is not None
        assert tool.permission == ToolPermission.WRITE
        assert executor.requires_approval(name)
    assert executor.requires_approval("delete_item")
    schemas = {s["function"]["name"]: s["function"] for s in executor.get_tool_schemas()}
    assert set(schemas["lend_item"]["parameters"]["properties"]) == {"item_id", "borrower", "due_back"}
    assert set(schemas["mark_gone"]["parameters"]["properties"]) >= {"item_id", "reason", "date", "buyer", "price"}


def test_api_mcp_does_not_list_or_run_the_new_tools() -> None:
    from server.api import mcp as module
    from server.dependencies import get_executor, require_auth

    executor = _executor(_Homebox(_item()))
    app = FastAPI()
    app.include_router(module.router)
    app.dependency_overrides[get_executor] = lambda: executor
    app.dependency_overrides[require_auth] = lambda: None
    client = TestClient(app)

    listed = client.get("/mcp/v1/tools").json()["tools"]
    assert "get_item" in listed
    assert not set(STATE_TOOLS) & set(listed)
    for name in STATE_TOOLS:
        assert client.post(f"/mcp/v1/tools/{name}", json={"token": "t", "item_id": "item-1"}).status_code == 403


def test_without_an_item_state_service_state_is_left_out_and_changes_fail() -> None:
    stub = _Homebox(_item(**LENT))
    bare = ToolExecutor(stub)  # ty: ignore[invalid-argument-type]

    lend = _run(bare, "lend_item", {"item_id": "item-1", "borrower": "Jonas"})

    assert (lend.success, lend.error) == (False, "Item state changes are not available here")
    assert "state" not in _run(bare, "get_item", {"item_id": "item-1"}).data
    assert stub.update_calls == []


# ---- lend_item ------------------------------------------------------------------------------


def test_lend_item_writes_what_the_item_page_writes_and_remembers_the_borrower(_borrower_list: Borrowers) -> None:
    stub = _Homebox(_item())

    result = _run(_executor(stub), "lend_item", {"item_id": "item-1", "borrower": " Jonas ", "due_back": "2026-12-24"})

    assert result.success, result.error
    texts = _texts(stub.item)
    assert (texts["Lent to"], texts["Lent since"], texts["Due back"]) == ("Jonas", "2026-12-19", "2026-12-24")
    assert result.data["message"] == "Lent to Jonas"
    assert result.data["state"]["loan"]["lentTo"] == "Jonas"
    assert asyncio.run(_borrower_list.suggest("jon", _no_seed)) == ["Jonas"]


async def _no_seed() -> list[str]:
    return []


def test_lend_item_uses_the_known_spelling() -> None:
    stub = _Homebox(_item())
    stub.seed_values = ["Jonas"]

    _run(_executor(stub), "lend_item", {"item_id": "item-1", "borrower": "jonas"})

    assert _texts(stub.item)["Lent to"] == "Jonas"


def test_lend_item_rejects_a_bad_date_and_a_blank_borrower() -> None:
    stub = _Homebox(_item())
    executor = _executor(stub)

    assert not _run(executor, "lend_item", {"item_id": "item-1", "borrower": "Jonas", "due_back": "Friday"}).success
    assert not _run(executor, "lend_item", {"item_id": "item-1", "borrower": "  "}).success
    assert stub.update_calls == []


# ---- return_item, mark_gone, undo_gone ------------------------------------------------------


def test_return_item_and_its_refusal_in_the_services_words() -> None:
    stub = _Homebox(_item(**LENT))
    executor = _executor(stub)

    done = _run(executor, "return_item", {"item_id": "item-1"})
    assert done.success, done.error
    assert "Lent to" not in _texts(stub.item)

    again = _run(executor, "return_item", {"item_id": "item-1"})
    assert not again.success
    assert again.error  # the service's 409 detail, not a status code
    assert "409" not in again.error


def test_mark_gone_then_undo_gone() -> None:
    stub = _Homebox(_item())
    executor = _executor(stub)

    gone = _run(executor, "mark_gone", {"item_id": "item-1", "reason": "Thrown away", "note": "broken"})
    assert gone.success, gone.error
    assert gone.data["message"] == "Gone: thrown away"
    assert stub.item["archived"] is True
    assert _texts(stub.item)["Gone reason"] == "Thrown away"
    assert _texts(stub.item)["Gone date"] == "2026-12-19"

    back = _run(executor, "undo_gone", {"item_id": "item-1"})
    assert back.success, back.error
    assert stub.item["archived"] is False
    assert "Gone reason" not in _texts(stub.item)


def test_mark_gone_sold_takes_buyer_price_and_date() -> None:
    stub = _Homebox(_item())

    result = _run(
        _executor(stub),
        "mark_gone",
        {"item_id": "item-1", "reason": "Sold", "buyer": "Max", "price": 40, "date": "2026-12-01"},
    )

    assert result.success, result.error
    assert (stub.item["soldTo"], stub.item["soldPrice"], stub.item["soldDate"]) == ("Max", 40, "2026-12-01")
    assert _texts(stub.item)["Gone date"] == "2026-12-01"


def test_mark_gone_on_a_gone_item_and_a_bad_reason_fail() -> None:
    stub = _Homebox(_gone_item())
    executor = _executor(stub)

    assert not _run(executor, "mark_gone", {"item_id": "item-1", "reason": "Lost"}).success
    assert not _run(executor, "mark_gone", {"item_id": "item-1", "reason": "Broken"}).success


# ---- state in results -----------------------------------------------------------------------


def test_get_item_carries_the_state_with_overdue_from_the_device_date() -> None:
    stub = _Homebox(_item(**LENT))

    result = _run(_executor(stub), "get_item", {"item_id": "item-1"})

    state = result.data["state"]
    assert state["status"] == "lent"
    assert state["loan"]["lentTo"] == "Jonas"
    assert state["loan"]["overdue"] is True
    assert state["loan"]["daysOverdue"] == 18


def test_get_item_on_a_gone_item_says_why() -> None:
    stub = _Homebox(
        {**_gone_item(), "fields": [{"id": "g", "type": "text", "name": "Gone reason", "textValue": "Lost"}]}
    )

    result = _run(_executor(stub), "get_item", {"item_id": "item-1"})

    assert result.data["state"]["status"] == "gone"
    assert result.data["state"]["gone"]["reason"] == "Lost"


def test_list_results_show_gone_but_say_a_loan_needs_get_item() -> None:
    executor = _executor(_ChatHomebox(_gone_item()))
    lent = _executor(_ChatHomebox(_item(**LENT)))

    gone_entry = _run(executor, "list_items", {}).data["items"][0]
    lent_entry = _run(lent, "search_items", {"query": "x"}).data["items"][0]

    assert gone_entry["state"] == {"status": "gone"}
    assert "state" not in lent_entry  # Homebox's list has no custom fields
    descriptions = {t.name: t.description for t in lent.list_tools()}
    assert "get_item" in descriptions["list_items"]
    assert "get_item" in descriptions["search_items"]


# ---- update_item keeps the state ------------------------------------------------------------


@pytest.mark.parametrize("make", [lambda: _item(**LENT), _gone_item])
def test_update_item_keeps_the_loan_archived_and_the_sold_fields(make: Any) -> None:
    source = make()
    stub = _Homebox(source)

    result = _run(_executor(stub), "update_item", {"item_id": "item-1", "description": "new"})

    assert result.success, result.error
    sent = stub.update_calls[0]
    assert sent["description"] == "new"
    assert sent["fields"] == source["fields"]
    for key in ("archived", "soldTo", "soldPrice", "soldDate"):
        assert sent[key] == source[key]


def test_update_item_cannot_archive_or_unarchive() -> None:
    stub = _Homebox(_item())
    executor = _executor(stub)

    schemas = {s["function"]["name"]: s["function"] for s in executor.get_tool_schemas()}
    assert "archived" not in schemas["update_item"]["parameters"]["properties"]
    assert not _run(executor, "update_item", {"item_id": "item-1", "archived": True}).success
    assert stub.update_calls == []


# ---- approval text and system prompt --------------------------------------------------------


def _summary(name: str, args: dict[str, Any], item: dict[str, Any] | None = None) -> str | None:
    stub = _Homebox(item or _item())
    info = asyncio.run(_executor(stub).get_display_info(name, {"item_id": "item-1", **args}, "t", TODAY))
    return info.summary


def test_approval_cards_read_in_words() -> None:
    name = _item()["name"]
    assert (
        _summary("lend_item", {"borrower": "Jonas", "due_back": "2026-12-01"})
        == f"Lend {name} to Jonas, due back 1 Dec"
    )
    assert _summary("lend_item", {"borrower": "Jonas"}) == f"Lend {name} to Jonas"
    assert (
        _summary("lend_item", {"borrower": "Jonas", "due_back": "2027-01-05"})
        == f"Lend {name} to Jonas, due back 5 Jan 2027"
    )
    assert _summary("return_item", {}, _item(**LENT)) == f"Mark {name} as returned from Jonas"
    assert _summary("mark_gone", {"reason": "Thrown away"}) == f"Mark {name} as gone: thrown away"
    assert (
        _summary("mark_gone", {"reason": "Sold", "buyer": "Max", "price": 40, "date": "2026-12-01"})
        == f"Mark {name} as gone: sold to Max for 40, 1 Dec"
    )
    assert (
        _summary("mark_gone", {"reason": "Given away", "recipient": "Lisa"})
        == f"Mark {name} as gone: given away to Lisa"
    )
    assert _summary("undo_gone", {}) == f"Bring {name} back: not gone after all"
    assert _summary("update_item", {"name": "x"}) is None


def test_system_prompt_routes_leaving_the_household_to_mark_gone() -> None:
    prompt = LLMClient.get_system_prompt(TODAY)

    assert "mark_gone" in prompt and "NOT delete_item" in prompt
    assert "mistakes and duplicates" in prompt
    assert "lend_item" in prompt and "return_item" in prompt and "undo_gone" in prompt
    assert "Today's date is 2026-12-19" in prompt
    assert "delete_item" in {t.name for t in _executor(_Homebox(_item())).list_tools()}
    delete = _executor(_Homebox(_item())).get_tool("delete_item")
    assert delete is not None and "mark_gone" in delete.description
