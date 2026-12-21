"""Maybe you meant (spec #41, ticket #103): items found by meaning when a typed query turns up
little, through ``search(index, SearchQuery)`` and ``GET /api/search``, with ``FakeEmbedder``
(tests/search_fakes.py) standing in for the model."""

from __future__ import annotations

import asyncio
import threading
from pathlib import Path
from typing import ClassVar

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from search_fakes import FakeEmbedder, FakeHomebox

from homebox_companion.homebox.client import HomeboxWrite
from homebox_companion.search import SearchIndex, SearchQuery, search
from homebox_companion.search.embedder import Embedder
from homebox_companion.search.embedding_model import MODEL_FILE, TOKENIZER_FILE, default_model_dir
from homebox_companion.search.indexes import SearchIndexes

TOKEN = "token"


def _homebox() -> FakeHomebox:
    h = FakeHomebox()
    h.add_location("kitchen", "Kitchen")
    h.add_location("garage", "Garage")
    h.add_tag("tools", "Tools")
    h.add_item("kettle", "Electric kettle", parent="kitchen")
    h.add_item("drill", "Cordless drill", parent="garage", tags=("tools",))
    h.add_item("saw", "Saw", parent="garage", tags=("tools",))
    return h


async def _index(h: FakeHomebox, embedder: FakeEmbedder | None = None) -> SearchIndex:
    fake = embedder or FakeEmbedder()
    index = SearchIndex("g", embedder=lambda: fake)
    await index.refresh(h, TOKEN)
    return index


def _ids(hits) -> list[str]:
    return [hit.item.id for hit in hits]


@pytest.mark.asyncio
async def test_a_german_query_finds_the_english_kettle_by_meaning() -> None:
    index = await _index(_homebox())

    result = search(index, SearchQuery(q="Wasserkocher"))

    assert result.hits == []
    assert _ids(result.maybe_meant) == ["kettle"]
    assert result.maybe_meant[0].score > 0.45


@pytest.mark.asyncio
async def test_a_query_with_five_or_more_hits_gets_no_maybe_meant() -> None:
    h = _homebox()
    for n in range(5):
        h.add_item(f"kettle-{n}", f"Kettle {n}", parent="kitchen")
    index = await _index(h)

    assert len(search(index, SearchQuery(q="kettle")).hits) == 6
    assert search(index, SearchQuery(q="kettle")).maybe_meant == []


@pytest.mark.asyncio
async def test_hits_already_shown_are_left_out() -> None:
    h = _homebox()
    h.add_item("kettle-2", "Wasserkocher", parent="kitchen")
    index = await _index(h)

    result = search(index, SearchQuery(q="Wasserkocher"))

    assert _ids(result.hits) == ["kettle-2"]
    assert _ids(result.maybe_meant) == ["kettle"]


@pytest.mark.asyncio
async def test_an_empty_query_with_or_without_filters_gets_none() -> None:
    index = await _index(_homebox())

    assert search(index, SearchQuery()).maybe_meant == []
    assert search(index, SearchQuery(location="kitchen")).maybe_meant == []


@pytest.mark.asyncio
async def test_the_filters_apply_to_maybe_meant() -> None:
    h = _homebox()
    h.add_item("drill-2", "Bohrmaschine", parent="kitchen")
    index = await _index(h)

    assert _ids(search(index, SearchQuery(q="Akkuschrauber")).maybe_meant) == ["drill-2", "drill"]
    assert _ids(search(index, SearchQuery(q="Akkuschrauber", location="garage")).maybe_meant) == ["drill"]
    assert _ids(search(index, SearchQuery(q="Akkuschrauber", tags=("tools",))).maybe_meant) == ["drill"]
    assert search(index, SearchQuery(q="Akkuschrauber", state="gone")).maybe_meant == []


@pytest.mark.asyncio
async def test_only_items_above_the_floor_come_most_similar_first_and_gone_last() -> None:
    h = _homebox()
    h.add_item("old-drill", "Drill", archived=True)
    h.add_item("drill-3", "Drill bit set drill", parent="garage")
    index = await _index(h)

    result = search(index, SearchQuery(q="Bohrmaschine"))

    assert "kettle" not in _ids(result.maybe_meant)
    assert _ids(result.maybe_meant)[-1] == "old-drill"
    scores = [hit.score for hit in result.maybe_meant[:-1]]
    assert scores == sorted(scores, reverse=True)


@pytest.mark.asyncio
async def test_items_below_the_0_45_floor_are_not_offered() -> None:
    h = _homebox()
    h.add_item("stand", "kettle stand red metal shiny")  # 1 shared word of 5: cosine 0.447
    h.add_item("lid", "kettle lid red metal")  # 1 of 4: cosine 0.5
    index = await _index(h)

    offered = _ids(search(index, SearchQuery(q="Wasserkocher")).maybe_meant)

    assert "lid" in offered and "kettle" in offered
    assert "stand" not in offered


class _CodeEmbedder(FakeEmbedder):
    """Puts code-like words on the same axis as "gizmo", so a code query would find the gizmo by meaning."""

    CONCEPTS: ClassVar[dict[str, int]] = {
        **FakeEmbedder.CONCEPTS,
        **dict.fromkeys(["gizmo", "xk22", "90311", "001", "281", "000", "016", "4006381333931", "m8"], 5),
    }


@pytest.mark.asyncio
@pytest.mark.parametrize("q", ["XK22", "001-281", "000-016", "4006381333931", "XK22 90311", "m8"])
async def test_a_query_that_looks_like_a_code_gets_no_maybe_meant(q: str) -> None:
    h = _homebox()
    h.add_item("gizmo", "Gizmo")
    index = await _index(h, _CodeEmbedder())

    assert search(index, SearchQuery(q=q)).maybe_meant == []
    assert _ids(search(index, SearchQuery(q=f"thing {q}")).maybe_meant)[0] == "gizmo"  # a real word beside it


@pytest.mark.asyncio
async def test_a_query_with_one_real_word_beside_a_code_still_gets_maybe_meant() -> None:
    h = _homebox()
    h.add_item("k2", "Kettle")
    index = await _index(h)

    assert _ids(search(index, SearchQuery(q="Wasserkocher 2000W")).maybe_meant)[0] == "k2"


@pytest.mark.asyncio
async def test_at_most_five_items() -> None:
    h = _homebox()
    for n in range(8):
        h.add_item(f"drill-{n}", f"Bohrmaschine {n}")
    index = await _index(h)

    assert len(search(index, SearchQuery(q="Akkuschrauber")).maybe_meant) == 5


@pytest.mark.asyncio
async def test_an_unavailable_embedder_removes_maybe_meant_and_nothing_else() -> None:
    on = await _index(_homebox())
    off = await _index(_homebox(), FakeEmbedder(available=False))

    for q in ("Wasserkocher", "drill", "Kettel", "garage"):
        with_it, without = search(on, SearchQuery(q=q)), search(off, SearchQuery(q=q))
        assert without.maybe_meant == []
        assert (without.hits, without.total, without.did_you_mean, without.places) == (
            with_it.hits,
            with_it.total,
            with_it.did_you_mean,
            with_it.places,
        )
    assert search(on, SearchQuery(q="Wasserkocher")).maybe_meant
    assert len(off.vectors) == 0


@pytest.mark.asyncio
async def test_without_any_embedder_there_is_no_maybe_meant() -> None:
    index = SearchIndex("g")
    await index.refresh(_homebox(), TOKEN)

    assert search(index, SearchQuery(q="Wasserkocher")).maybe_meant == []


# -- the vectors in the index -----------------------------------------------------------------


@pytest.mark.asyncio
async def test_each_item_is_embedded_from_its_name_tags_description_make_model_and_place() -> None:
    h = FakeHomebox()
    h.add_location("garage", "Garage")
    h.add_location("shelf", "Shelf A", parent="garage")
    h.add_tag("tools", "Tools")
    h.add_item(
        "drill",
        "Cordless drill",
        parent="shelf",
        tags=("tools",),
        description="18 V",
        manufacturer="Bosch",
        modelNumber="GSR 18V",
        notes="not embedded",
        serialNumber="SN-1",
    )
    embedder = FakeEmbedder()

    await _index(h, embedder)

    assert embedder.embedded == ["Cordless drill · Tools · 18 V · Bosch · GSR 18V · Shelf A"]


@pytest.mark.asyncio
async def test_a_refresh_embeds_only_items_whose_embedding_text_changed() -> None:
    h = _homebox()
    embedder = FakeEmbedder()
    index = await _index(h, embedder)
    embedder.embedded.clear()

    h.edit("drill", notes="Charger in the case")  # notes aren't embedded
    h.edit("saw", name="Hand saw")
    h.add_tag("garden", "Garden")
    h.edit("kettle", tag_ids=["garden"])
    await index.refresh(h, TOKEN)

    assert sorted(embedder.embedded) == ["Electric kettle · Garden · Kitchen", "Hand saw · Tools · Garage"]


@pytest.mark.asyncio
async def test_renaming_a_location_re_embeds_the_items_in_it() -> None:
    h = _homebox()
    embedder = FakeEmbedder()
    index = await _index(h, embedder)
    embedder.embedded.clear()

    h.rename_location("garage", "Workshop")
    await index.refresh(h, TOKEN)

    assert sorted(embedder.embedded) == ["Cordless drill · Tools · Workshop", "Saw · Tools · Workshop"]


@pytest.mark.asyncio
async def test_a_companion_write_re_embeds_that_item_at_once_and_a_deleted_item_loses_its_vector() -> None:
    h = _homebox()
    embedder = FakeEmbedder()
    index = await _index(h, embedder)
    embedder.embedded.clear()

    await index.apply(h, TOKEN, HomeboxWrite("item", "kettle", h.edit("kettle", name="Wasserkocher")))
    await index.embed()

    assert embedder.embedded == ["Wasserkocher · Kitchen"]
    del h.items["saw"]
    await index.apply(h, TOKEN, HomeboxWrite("item_deleted", "saw"))
    await index.embed()
    assert "saw" not in index.vectors
    assert _ids(search(index, SearchQuery(q="Wasserkocher")).hits) == ["kettle"]


@pytest.mark.asyncio
async def test_on_a_first_build_text_search_answers_before_the_vectors_are_made() -> None:
    started, release = threading.Event(), threading.Event()

    class SlowEmbedder(FakeEmbedder):
        def embed_texts(self, texts):
            started.set()
            release.wait(5)
            return super().embed_texts(texts)

    h, slow = _homebox(), SlowEmbedder()
    index = SearchIndex("g", embedder=lambda: slow)
    refresh = index.refresh(h, TOKEN)
    assert await asyncio.to_thread(started.wait, 5)

    assert index.complete and len(index.items) == 3
    assert _ids(search(index, SearchQuery(q="kettle")).hits) == ["kettle"]
    assert len(index.vectors) == 0
    # The text refresh is done: the status says so (a client polling it stops), vectors still come
    assert (index.status.refreshing, index.status.building, index.status.updated_at is not None) == (False, False, True)
    release.set()
    await refresh
    assert len(index.vectors) == 3


@pytest.mark.asyncio
async def test_vectors_are_saved_in_the_snapshot_and_not_made_again_after_a_restart(tmp_path: Path) -> None:
    h = _homebox()
    embedder = FakeEmbedder()
    await SearchIndexes(tmp_path, embedder=lambda: embedder).get("g").refresh(h, TOKEN)
    embedder.embedded.clear()

    after = SearchIndexes(tmp_path, embedder=lambda: embedder).get("g")  # a fresh process

    assert len(after.vectors) == 3
    assert _ids(search(after, SearchQuery(q="Wasserkocher")).maybe_meant) == ["kettle"]
    await after.refresh(h, TOKEN)
    assert embedder.embedded == []


@pytest.mark.asyncio
async def test_a_model_change_re_embeds_every_item_on_the_next_refresh(tmp_path: Path) -> None:
    h = _homebox()
    old = FakeEmbedder(model_id="model@1")
    await SearchIndexes(tmp_path, embedder=lambda: old).get("g").refresh(h, TOKEN)

    new = FakeEmbedder(model_id="model@2")
    after = SearchIndexes(tmp_path, embedder=lambda: new).get("g")
    assert search(after, SearchQuery(q="Wasserkocher")).maybe_meant == []  # old vectors never meet a new query

    await after.refresh(h, TOKEN)

    assert len(new.embedded) == 3
    assert after.vectors.model_id == "model@2"
    assert _ids(search(after, SearchQuery(q="Wasserkocher")).maybe_meant) == ["kettle"]


@pytest.mark.asyncio
async def test_a_turned_off_embedder_keeps_the_saved_vectors_for_when_it_is_back(tmp_path: Path) -> None:
    h = _homebox()
    embedder = FakeEmbedder()
    await SearchIndexes(tmp_path, embedder=lambda: embedder).get("g").refresh(h, TOKEN)

    off = SearchIndexes(tmp_path, embedder=lambda: FakeEmbedder(available=False)).get("g")
    await off.refresh(h, TOKEN)

    assert len(off.vectors) == 3


# -- the API ----------------------------------------------------------------------------------


def _app(homebox: FakeHomebox, indexes: SearchIndexes, embedder: FakeEmbedder) -> TestClient:
    from server.api import config as config_module
    from server.api import search as search_module
    from server.dependencies import get_client, get_embedder, get_search_indexes, get_token

    app = FastAPI()
    app.include_router(search_module.router)
    app.include_router(config_module.router)
    app.dependency_overrides[get_client] = lambda: homebox
    app.dependency_overrides[get_token] = lambda: "fake-token"
    app.dependency_overrides[get_search_indexes] = lambda: indexes
    app.dependency_overrides[get_embedder] = lambda: embedder
    return TestClient(app)


def _built(http: TestClient, params: dict[str, str]) -> dict:
    for _ in range(100):
        body = http.get("/search", params=params).json()
        if not body["status"]["refreshing"]:
            return body
    raise AssertionError("the index never finished building")


def test_the_api_lists_maybe_meant_in_the_hit_shape_and_applies_the_filters(tmp_path: Path) -> None:
    embedder = FakeEmbedder()
    with _app(_homebox(), SearchIndexes(tmp_path, embedder=lambda: embedder), embedder) as http:
        body = _built(http, {"q": "Wasserkocher"})
        filtered = http.get("/search", params={"q": "Wasserkocher", "location": "garage"}).json()
        many = http.get("/search", params={"q": "a"}).json()

    assert body["hits"] == [] and body["total"] == 0
    [kettle] = body["maybe_meant"]
    assert kettle["id"] == "kettle"
    assert kettle["name"] == "Electric kettle"
    assert kettle["path"] == [{"id": "kitchen", "name": "Kitchen"}]
    assert kettle["state"]["status"] == "home"
    assert kettle["matchField"] is None and kettle["snippet"] == []
    assert filtered["maybe_meant"] == []
    assert many["maybe_meant"] == []


def test_with_semantic_search_off_the_api_has_no_maybe_meant_and_settings_says_why(tmp_path: Path) -> None:
    off = FakeEmbedder(available=False)
    on = FakeEmbedder()
    with _app(_homebox(), SearchIndexes(tmp_path / "off", embedder=lambda: off), off) as http:
        without = _built(http, {"q": "Wasserkocher"})
        config = http.get("/config").json()
    with _app(_homebox(), SearchIndexes(tmp_path / "on", embedder=lambda: on), on) as http:
        with_it = _built(http, {"q": "Wasserkocher"})
        config_on = http.get("/config").json()

    assert without["maybe_meant"] == []
    assert with_it["maybe_meant"]
    assert {k: v for k, v in without.items() if k not in ("maybe_meant", "status")} == {
        k: v for k, v in with_it.items() if k not in ("maybe_meant", "status")
    }
    assert config["search_semantic"] == {"available": False, "reason": "Turned off by HBC_SEARCH_SEMANTIC=false."}
    assert config_on["search_semantic"] == {"available": True, "reason": None}


# -- the real model ---------------------------------------------------------------------------

_MODEL_DIR = default_model_dir()


@pytest.mark.skipif(
    not ((_MODEL_DIR / MODEL_FILE).is_file() and (_MODEL_DIR / TOKENIZER_FILE).is_file()),
    reason="embedding model not fetched (uv run python -m homebox_companion.search.embedding_model)",
)
@pytest.mark.asyncio
async def test_with_the_real_model_wasserkocher_finds_the_electric_kettle() -> None:
    h = _homebox()
    h.add_location("hall", "Hall")
    h.add_item("jacket", "Winter jacket", parent="hall")
    h.add_item("lamp", "Desk lamp", parent="hall")
    embedder = Embedder(_MODEL_DIR)
    index = SearchIndex("g", embedder=lambda: embedder)
    await index.refresh(h, TOKEN)

    result = search(index, SearchQuery(q="Wasserkocher"))

    assert result.hits == []
    assert _ids(result.maybe_meant)[0] == "kettle"
    assert {"jacket", "lamp"}.isdisjoint(_ids(result.maybe_meant))
