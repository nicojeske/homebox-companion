"""The client tells its write listener of every write it makes (spec #41, write-through), and
names the group a token acts on.

Homebox is an ``httpx.MockTransport``; responses follow what Homebox 0.26.1 returned live: every
item write (POST, PUT, photo upload, attachment PUT) answers with the whole item, a delete with
nothing, ``GET /groups`` with the current group and 403 for a group the user isn't in.
"""

from __future__ import annotations

from typing import Any

import httpx
import pytest

from homebox_companion import HomeboxClient, ItemCreate
from homebox_companion.core.exceptions import HomeboxAPIError
from homebox_companion.homebox.client import HomeboxWrite

ITEM = {"id": "item-1", "name": "Drill", "entityType": {"isLocation": False}, "imageId": "att-1"}
LOCATION = {"id": "loc-1", "name": "Garage", "entityType": {"isLocation": True}}
TAG = {"id": "tag-1", "name": "Tools"}


def _homebox(request: httpx.Request) -> httpx.Response:
    path, method = request.url.path.removeprefix("/api/v1"), request.method
    if path == "/entity-types":
        return httpx.Response(
            200, json=[{"id": "type-item", "isLocation": False}, {"id": "type-loc", "isLocation": True}]
        )
    if path.startswith("/tags"):
        return httpx.Response(204) if method == "DELETE" else httpx.Response(200, json=TAG)
    if path.startswith("/entities/item-1/attachments"):
        return httpx.Response(204) if method == "DELETE" else httpx.Response(200, json=ITEM)
    if path == "/entities/loc-1" and method == "GET":
        return httpx.Response(200, json=LOCATION)
    if path.startswith("/entities"):
        if method == "DELETE":
            return httpx.Response(204)
        body = request.read()
        return httpx.Response(200, json=LOCATION if b"type-loc" in body or "loc-1" in path else ITEM)
    return httpx.Response(404)


class _Heard:
    def __init__(self) -> None:
        self.writes: list[tuple[str, HomeboxWrite]] = []

    async def __call__(self, token: str, write: HomeboxWrite) -> None:
        self.writes.append((token, write))


def _client(handler: Any = _homebox) -> HomeboxClient:
    return HomeboxClient("http://homebox/api/v1", httpx.AsyncClient(transport=httpx.MockTransport(handler)))


@pytest.mark.asyncio
async def test_every_write_tells_the_listener_what_changed_with_the_response() -> None:
    client, heard = _client(), _Heard()
    client.write_listener = heard

    await client.create_item("t", ItemCreate(name="Drill"))
    await client.update_item("t", "item-1", {"name": "Drill"})
    await client.upload_attachment("t", "item-1", b"jpeg", "a.jpg")
    await client.update_attachment("t", "item-1", "att-1", title="a", primary=True)
    await client.delete_attachment("t", "item-1", "att-1")
    await client.delete_item("t", "item-1")
    await client.create_tag("t", "Tools")
    await client.update_tag("t", "tag-1", "Tools")
    await client.delete_tag("t", "tag-1")
    await client.create_location("t", "Garage")
    await client.update_location("t", "loc-1", "Garage")
    await client.delete_location("t", "loc-1")

    assert heard.writes == [
        ("t", HomeboxWrite("item", "item-1", ITEM)),
        ("t", HomeboxWrite("item", "item-1", ITEM)),
        ("t", HomeboxWrite("item", "item-1", ITEM)),
        ("t", HomeboxWrite("item", "item-1", ITEM)),
        ("t", HomeboxWrite("item", "item-1")),
        ("t", HomeboxWrite("item_deleted", "item-1")),
        ("t", HomeboxWrite("tag", "tag-1", TAG)),
        ("t", HomeboxWrite("tag", "tag-1", TAG)),
        ("t", HomeboxWrite("tag", "tag-1")),
        ("t", HomeboxWrite("location", "loc-1", LOCATION)),
        ("t", HomeboxWrite("location", "loc-1", LOCATION)),
        ("t", HomeboxWrite("location", "loc-1")),
    ]


@pytest.mark.asyncio
async def test_a_failing_listener_never_fails_the_write() -> None:
    async def broken(token: str, write: HomeboxWrite) -> None:
        raise RuntimeError("index broken")

    client = _client()
    client.write_listener = broken

    assert await client.update_item("t", "item-1", {"name": "Drill"}) == ITEM


@pytest.mark.asyncio
async def test_a_failed_write_tells_the_listener_nothing() -> None:
    client, heard = _client(lambda request: httpx.Response(500, json={"error": "boom"})), _Heard()
    client.write_listener = heard

    with pytest.raises(HomeboxAPIError):
        await client.update_item("t", "item-1", {"name": "Drill"})

    assert heard.writes == []


@pytest.mark.asyncio
async def test_the_current_group_is_asked_once_per_token_and_requested_group() -> None:
    asked: list[str | None] = []

    def groups(request: httpx.Request) -> httpx.Response:
        tenant = request.headers.get("X-Tenant")
        asked.append(tenant)
        if tenant == "not-mine":
            return httpx.Response(403, json={"error": "user does not have access to the requested tenant"})
        return httpx.Response(200, json={"id": tenant or "default-group", "name": "Home"})

    requested: dict[str, str] = {}
    client = HomeboxClient(
        "http://homebox/api/v1",
        httpx.AsyncClient(transport=httpx.MockTransport(groups)),
        extra_headers_factory=lambda: dict(requested),
    )

    assert await client.current_group_id("t") == "default-group"
    assert await client.current_group_id("t") == "default-group"
    requested["X-Tenant"] = "group-2"
    assert await client.current_group_id("t") == "group-2"
    requested["X-Tenant"] = "not-mine"
    with pytest.raises(HomeboxAPIError):
        await client.current_group_id("t")

    assert asked == [None, "group-2", "not-mine"]


@pytest.mark.asyncio
async def test_each_token_keeps_its_own_group_after_other_users_log_in() -> None:
    # Homebox 0.26 answers a login with ``hb.auth.token`` cookies and, given such a cookie,
    # acts as its user whatever the bearer token says (seen live: spec #41 cross-user leak).
    def homebox(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/users/login"):
            user = "alice" if b"alice" in request.read() else "bob"
            return httpx.Response(
                200,
                json={"token": f"Bearer token-{user}", "expiresAt": "2099-01-01T00:00:00Z"},
                headers={"Set-Cookie": f"hb.auth.token=token-{user}; Path=/; HttpOnly"},
            )
        cookie = request.headers.get("Cookie", "")
        user = cookie.removeprefix("hb.auth.token=token-") if cookie else request.headers["Authorization"][13:]
        return httpx.Response(200, json={"id": f"group-{user}", "name": f"{user}'s Home"})

    client = _client(homebox)

    alice = (await client.login("alice", "pw"))["token"]
    bob = (await client.login("bob", "pw"))["token"]

    assert await client.current_group_id(alice) == "group-alice"
    assert await client.current_group_id(bob) == "group-bob"


@pytest.mark.asyncio
async def test_a_group_the_user_isnt_in_is_refused_as_forbidden_not_as_a_homebox_failure() -> None:
    def homebox(request: httpx.Request) -> httpx.Response:
        return httpx.Response(403, json={"error": "user does not have access to the requested tenant"})

    with pytest.raises(HomeboxAPIError) as refused:
        await _client(homebox).current_group_id("t")

    assert (refused.value.status_code, refused.value.error_code) == (403, "FORBIDDEN")


@pytest.mark.asyncio
async def test_a_photo_upload_can_ask_to_become_primary() -> None:
    sent: list[bytes] = []

    def homebox(request: httpx.Request) -> httpx.Response:
        sent.append(request.read())
        return httpx.Response(200, json=ITEM)

    client = _client(homebox)

    await client.upload_attachment("t", "item-1", b"jpeg", "a.jpg")
    await client.upload_attachment("t", "item-1", b"jpeg", "a.jpg", primary=True)

    assert b'name="primary"' not in sent[0]
    assert b'name="primary"' in sent[1] and b"true" in sent[1]
