"""The duplicate keep (spec #45, ticket #158): copy attachments, clear asset IDs, write, delete last."""

from __future__ import annotations

import asyncio
from typing import Any

import pytest

from homebox_companion.core.exceptions import HomeboxAPIError
from server.schemas.cleanup import KeepAttachment, KeepMove, KeepRequest, KeepResponse
from server.services.duplicate_keep import keep_duplicates

TODAY = __import__("datetime").date(2026, 12, 21)


def _item(item_id: str, **extra: Any) -> dict[str, Any]:
    return {
        "id": item_id,
        "name": f"Drill {item_id}",
        "description": "",
        "quantity": 1,
        "assetId": "",
        "notes": "",
        "parent": {"id": "loc-a", "name": "Garage"},
        "tags": [],
        "fields": [],
        "attachments": [],
        **extra,
    }


def _att(att_id: str, title: str, type_: str = "photo", *, primary: bool = False, mime: str = "image/jpeg") -> dict:
    return {"id": att_id, "title": title, "type": type_, "primary": primary, "mimeType": mime, "thumbnail": {"id": "t"}}


class _Box:
    """An in-memory Homebox: items, attachments (bytes by id), a call log and one-shot failures."""

    def __init__(self, *items: dict[str, Any]) -> None:
        self.items = {i["id"]: i for i in items}
        self.log: list[tuple[str, str]] = []
        self.fail: dict[str, int] = {}  # operation -> the call number that fails (once)
        self.uploads: list[dict[str, Any]] = []
        self.calls: dict[str, int] = {}

    def _enter(self, op: str, item_id: str) -> None:
        self.log.append((op, item_id))
        self.calls[op] = self.calls.get(op, 0) + 1
        if self.fail.get(op) == self.calls[op]:
            raise HomeboxAPIError(f"{op} failed", context={"status_code": 500})

    async def get_item(self, token: str, item_id: str) -> dict[str, Any]:
        if item_id not in self.items:
            raise HomeboxAPIError("not found", context={"status_code": 404})
        return self.items[item_id]

    async def get_attachment(self, token: str, item_id: str, attachment_id: str) -> tuple[bytes, str]:
        self._enter("get_attachment", item_id)
        return f"bytes of {attachment_id}".encode(), "image/jpeg"

    async def upload_attachment(
        self,
        token: str,
        item_id: str,
        file_bytes: bytes,
        filename: str,
        mime_type: str = "image/jpeg",
        attachment_type: str = "photo",
        primary: bool = False,
    ) -> dict[str, Any]:
        self._enter("upload_attachment", item_id)
        item = self.items[item_id]
        first_photo = attachment_type == "photo" and not any(a["type"] == "photo" for a in item["attachments"])
        if primary and attachment_type == "photo":
            for a in item["attachments"]:
                a["primary"] = False
        made = _att(
            f"copy-{len(self.uploads)}",
            filename,
            attachment_type,
            primary=(primary or first_photo) and attachment_type == "photo",
            mime=mime_type,
        )
        item["attachments"].append(made)
        self.uploads.append({"to": item_id, "bytes": file_bytes, "primary": primary, **made})
        return item

    async def update_item(self, token: str, item_id: str, item_data: dict[str, Any]) -> dict[str, Any]:
        self._enter("update_item", item_id)
        item = self.items[item_id]
        data = {k: v for k, v in item_data.items() if k not in ("parentId", "tagIds", "fields")}
        item.update(data)
        if item_data.get("parentId"):
            item["parent"] = {"id": item_data["parentId"], "name": item_data["parentId"]}
        item["tags"] = [{"id": t, "name": t} for t in item_data["tagIds"]]
        item["fields"] = item_data["fields"]
        return item

    async def delete_item(self, token: str, item_id: str) -> None:
        self._enter("delete_item", item_id)
        del self.items[item_id]

    async def list_items(
        self,
        token: str,
        location_id: str | None = None,
        page: int | None = None,
        page_size: int | None = None,
        include_archived: bool = False,
        **_: Any,
    ) -> dict[str, Any]:
        """The entities whose parent is ``location_id`` (Homebox's ``parentIds``), page by page."""
        found = [i for i in self.items.values() if (i.get("parent") or {}).get("id") == location_id]
        size = page_size or 50
        start = ((page or 1) - 1) * size
        return {"items": found[start : start + size], "page": page or 1, "pageSize": size, "total": len(found)}


def _request(**changes: Any) -> KeepRequest:
    base: dict[str, Any] = {"keptId": "a", "deleteIds": ["b", "c"]}
    return KeepRequest(**{**base, **changes})


def _run(box: _Box, request: KeepRequest) -> KeepResponse:
    return asyncio.run(keep_duplicates(box, "t", request, today=TODAY))  # ty: ignore[invalid-argument-type]


def _statuses(response: KeepResponse) -> dict[str, str]:
    return {s.step: s.status for s in response.steps}


def test_keep_the_first_of_three_with_notes_from_another_gets_everything_and_the_others_go() -> None:
    box = _Box(
        _item("a", tags=[{"id": "t1"}], attachments=[_att("a1", "front.jpg", primary=True)]),
        _item(
            "b",
            notes="Bought 2019",
            tags=[{"id": "t2"}],
            attachments=[_att("b1", "side.jpg"), _att("b2", "Manual", "manual", mime="application/pdf")],
        ),
        _item("c", tags=[{"id": "t1"}, {"id": "t3"}], attachments=[_att("c1", "back.jpg")]),
    )

    response = _run(
        box,
        _request(
            takes=[KeepMove(key="notes", value="Bought 2019")],
            addTagIds=["t2", "t1", "t3"],
            attachments=[
                KeepAttachment(fromId="b", attachmentId="b1"),
                KeepAttachment(fromId="b", attachmentId="b2"),
                KeepAttachment(fromId="c", attachmentId="c1"),
            ],
        ),
    )

    assert response.ok
    assert set(box.items) == {"a"}
    kept = box.items["a"]
    assert kept["notes"] == "Bought 2019"
    assert [t["id"] for t in kept["tags"]] == ["t1", "t2", "t3"]
    assert [(a["title"], a["type"]) for a in kept["attachments"]] == [
        ("front.jpg", "photo"),
        ("side.jpg", "photo"),
        ("Manual", "manual"),
        ("back.jpg", "photo"),
    ]
    assert {u["primary"] for u in box.uploads} == {False}, "the kept item's primary photo stays"
    assert [a["primary"] for a in kept["attachments"]] == [True, False, False, False]
    assert box.uploads[0]["bytes"] == b"bytes of b1"


def test_without_a_primary_photo_the_first_copied_photo_becomes_primary() -> None:
    box = _Box(
        _item("a", attachments=[_att("a1", "Receipt", "receipt", mime="application/pdf")]),
        _item("b", attachments=[_att("b1", "one.jpg", primary=True), _att("b2", "two.jpg")]),
    )

    _run(
        box,
        _request(
            deleteIds=["b"],
            attachments=[KeepAttachment(fromId="b", attachmentId="b1"), KeepAttachment(fromId="b", attachmentId="b2")],
        ),
    )

    assert [u["primary"] for u in box.uploads] == [True, False]


def test_with_both_tagged_the_chosen_number_ends_on_the_kept_item_and_the_other_is_freed_first() -> None:
    box = _Box(_item("a", assetId="000-010"), _item("b", assetId="000-020"))

    response = _run(box, _request(deleteIds=["b"], assetId="000-020"))

    assert response.ok
    assert box.items["a"]["assetId"] == "000-020"
    updates = [(op, i) for op, i in box.log if op == "update_item"]
    assert updates == [("update_item", "b"), ("update_item", "a")], "cleared on the deleted item first"
    assert box.log[-1] == ("delete_item", "b")


def test_a_failure_while_copying_deletes_nothing_and_the_retry_finishes_then_deletes() -> None:
    box = _Box(
        _item("a"),
        _item("b", attachments=[_att("b1", "one.jpg"), _att("b2", "two.jpg")]),
        _item("c", attachments=[_att("c1", "three.jpg")]),
    )
    box.fail = {"upload_attachment": 2}
    request = _request(
        attachments=[
            KeepAttachment(fromId="b", attachmentId="b1"),
            KeepAttachment(fromId="b", attachmentId="b2"),
            KeepAttachment(fromId="c", attachmentId="c1"),
        ]
    )

    first = _run(box, request)

    assert not first.ok
    assert _statuses(first) == {
        "attachments": "failed",
        "asset_ids": "skipped",
        "write": "skipped",
        "children": "skipped",
        "delete": "skipped",
    }
    assert first.steps[0].copied == ["b1"]
    assert first.steps[0].detail == "Homebox failed to do that. Try again"
    assert set(box.items) == {"a", "b", "c"}, "nothing deleted"

    again = _run(box, request.model_copy(update={"copied": first.steps[0].copied}))

    assert again.ok
    assert set(box.items) == {"a"}
    assert [a["title"] for a in box.items["a"]["attachments"]] == ["one.jpg", "two.jpg", "three.jpg"], "no copy twice"


@pytest.mark.parametrize(
    ("operation", "call", "step", "asset_id"),
    [
        ("get_attachment", 1, "attachments", None),
        ("update_item", 1, "asset_ids", "000-020"),
        ("update_item", 2, "write", "000-020"),
        ("update_item", 1, "write", None),
    ],
)
def test_a_failure_at_any_step_names_it_and_deletes_nothing_and_the_retry_skips_what_is_done(
    operation: str, call: int, step: str, asset_id: str | None
) -> None:
    box = _Box(
        _item("a", assetId="000-010", attachments=[_att("a1", "x.jpg", primary=True)]),
        _item("b", assetId="000-020", attachments=[_att("b1", "one.jpg")]),
    )
    box.fail = {operation: call}
    request = _request(
        deleteIds=["b"], attachments=[KeepAttachment(fromId="b", attachmentId="b1")], addTagIds=["t9"], assetId=asset_id
    )
    if asset_id is None:
        box.items["b"]["assetId"] = ""

    first = _run(box, request)

    failed = [s for s in first.steps if s.status == "failed"]
    assert [s.step for s in failed] == [step]
    assert "b" in box.items and ("delete_item", "b") not in box.log

    done = [s.step for s in first.steps if s.status == "done"]
    calls_before = dict(box.calls)
    again = _run(box, request.model_copy(update={"done": done, "copied": first.steps[0].copied}))

    assert again.ok
    assert set(box.items) == {"a"}
    for name in done:
        if name == "attachments":
            assert box.calls.get("upload_attachment") == calls_before.get("upload_attachment")
            assert len(box.uploads) == 1


def test_the_children_of_a_deleted_duplicate_move_into_the_kept_item_before_the_delete() -> None:
    box = _Box(
        _item("a"),
        _item("b"),
        _item("c"),
        _item("cord", parent={"id": "b", "name": "b"}),
        _item("lent", parent={"id": "b", "name": "b"}, fields=[{"name": "Lent to", "type": "text", "textValue": "Jo"}]),
        _item("gone", parent={"id": "c", "name": "c"}, archived=True),
    )

    response = _run(box, _request())

    assert response.ok
    assert [s.step for s in response.steps] == ["attachments", "asset_ids", "write", "children", "delete"]
    assert set(box.items) == {"a", "cord", "lent", "gone"}
    assert {box.items[i]["parent"]["id"] for i in ("cord", "lent", "gone")} == {"a"}, "nothing is orphaned"
    assert box.items["gone"]["archived"] is True, "a gone child stays gone"
    assert box.items["lent"]["fields"][0]["textValue"] == "Jo", "a lent child stays lent"
    first_delete = box.log.index(("delete_item", "b"))
    assert [op for op in box.log[:first_delete] if op == ("update_item", "cord")], "moved before the deletes"


def test_a_failed_child_move_deletes_nothing_and_the_retry_moves_the_rest_then_deletes() -> None:
    box = _Box(
        _item("a"),
        _item("b"),
        _item("one", parent={"id": "b", "name": "b"}),
        _item("two", parent={"id": "b", "name": "b"}),
    )
    box.fail = {"update_item": 3}  # the write is call 1 (a), the first child 2, the second child 3
    request = _request(deleteIds=["b"])

    first = _run(box, request)

    assert _statuses(first) == {
        "attachments": "done",
        "asset_ids": "done",
        "write": "done",
        "children": "failed",
        "delete": "skipped",
    }
    assert "b" in box.items

    done = [s.step for s in first.steps if s.status == "done"]
    again = _run(box, request.model_copy(update={"done": done}))

    assert again.ok
    assert set(box.items) == {"a", "one", "two"}
    assert {box.items[i]["parent"]["id"] for i in ("one", "two")} == {"a"}


def test_a_delete_that_finds_the_item_gone_counts_as_deleted() -> None:
    box = _Box(_item("a"), _item("b"), _item("c"))
    del box.items["b"]
    original = box.delete_item

    async def delete(token: str, item_id: str) -> None:
        if item_id == "b":
            raise HomeboxAPIError("gone", context={"status_code": 404})
        await original(token, item_id)

    box.delete_item = delete  # ty: ignore[invalid-assignment]

    assert _run(box, _request()).ok


def test_the_route_runs_the_keep_and_answers_every_step() -> None:
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from server.api import cleanup
    from server.dependencies import get_client, get_token

    box = _Box(_item("a"), _item("b", notes="x"))
    app = FastAPI()
    app.include_router(cleanup.router)
    app.dependency_overrides[get_client] = lambda: box
    app.dependency_overrides[get_token] = lambda: "t"
    http = TestClient(app)

    body = {"keptId": "a", "deleteIds": ["b"], "takes": [{"key": "notes", "value": "x"}], "done": ["attachments"]}
    response = http.post("/cleanup/duplicates/keep", json=body)

    assert response.status_code == 200
    assert response.json()["ok"] is True
    assert [s["status"] for s in response.json()["steps"]] == ["done"] * 5
    assert box.items["a"]["notes"] == "x"
    assert http.post("/cleanup/duplicates/keep", json={**body, "deleteIds": ["a"]}).status_code == 422
    assert http.post("/cleanup/duplicates/keep", json={**body, "takes": [{"key": "bogus"}]}).status_code == 422
