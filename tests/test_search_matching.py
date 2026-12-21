"""Typed queries (spec #41, Matching and ranking, Did you mean; ticket #97), through the one
search function ``search(index, SearchQuery)`` over an index built from ``FakeHomebox``."""

from __future__ import annotations

import random
import string
import time
from typing import Any

import pytest
from search_fakes import FakeHomebox

from homebox_companion.search import SearchIndex, SearchQuery, SearchResult, search


async def _index(homebox: FakeHomebox) -> SearchIndex:
    index = SearchIndex("group-1")
    await index.refresh(homebox, "token")
    return index


async def _search(homebox: FakeHomebox, q: str) -> SearchResult:
    return search(await _index(homebox), SearchQuery(q=q))


async def _names(homebox: FakeHomebox, q: str) -> list[str]:
    return [hit.item.name for hit in (await _search(homebox, q)).hits]


def _one(name: str, **item: Any) -> FakeHomebox:
    homebox = FakeHomebox()
    homebox.add_item("item", name, **item)
    return homebox


@pytest.mark.asyncio
async def test_dril_finds_the_drill_and_suggests_drill() -> None:
    homebox = FakeHomebox()
    homebox.add_item("drill", "Cordless drill")
    homebox.add_item("kettle", "Kettle")

    result = await _search(homebox, "dril")

    assert [hit.item.name for hit in result.hits] == ["Cordless drill"]
    assert result.did_you_mean == "drill"


@pytest.mark.asyncio
async def test_no_did_you_mean_when_the_word_is_in_the_inventory() -> None:
    homebox = FakeHomebox()
    homebox.add_item("drill", "Cordless drill")
    homebox.add_item("bit", "Dril bit set")

    result = await _search(homebox, "dril")

    assert {hit.item.name for hit in result.hits} == {"Cordless drill", "Dril bit set"}
    assert result.did_you_mean is None


@pytest.mark.asyncio
async def test_did_you_mean_corrects_only_the_misspelt_word_from_names_tags_makes_and_models() -> None:
    homebox = FakeHomebox()
    homebox.add_tag("tag-garden", "Garden")
    homebox.add_item("drill", "Cordless drill", manufacturer="Bosch", tags=("tag-garden",))

    assert (await _search(homebox, "Bosh dril")).did_you_mean == "bosch drill"
    assert (await _search(homebox, "garedn drill")).did_you_mean == "garden drill"
    # Words only in notes or descriptions are not suggested.
    notes = _one("Kettle", notes="Bought at Stuttgart market")
    assert (await _search(notes, "stutgart")).did_you_mean is None


@pytest.mark.asyncio
async def test_a_serial_fragment_finds_the_item_with_a_serial_match_line() -> None:
    homebox = FakeHomebox()
    homebox.add_item("drill", "Cordless drill", serialNumber="XK-22-9981")
    homebox.add_item("saw", "Jigsaw", serialNumber="ZZ-10-0001")

    for fragment in ("229", "XK-22", "9981", "22-99"):
        result = await _search(homebox, fragment)
        assert [hit.item.name for hit in result.hits] == ["Cordless drill"], fragment
        hit = result.hits[0]
        assert (hit.match_field, hit.match_label) == ("serial", "Serial")
        assert "".join(part.text for part in hit.snippet) == "XK-22-9981"
        assert [part.text for part in hit.snippet if part.match], fragment

    marked = (await _search(homebox, "229")).hits[0].snippet
    assert [(part.text, part.match) for part in marked] == [("XK-", False), ("22-9", True), ("981", False)]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("name", "query"),
    [
        ("Gießkanne", "giesskanne"),
        ("Giesskanne", "Gießkanne"),
        ("Bäume schneiden", "baume"),
        ("Baume", "BÄUME"),
        ("CORDLESS DRILL", "cordless"),
    ],
)
async def test_case_accents_and_sharp_s_are_ignored(name: str, query: str) -> None:
    assert await _names(_one(name), query) == [name]


@pytest.mark.asyncio
async def test_every_word_must_match_some_field() -> None:
    homebox = FakeHomebox()
    homebox.add_location("loc-garage", "Garage")
    homebox.add_item("drill", "Cordless drill", manufacturer="Bosch", parent="loc-garage")
    homebox.add_item("mower", "Lawn mower", manufacturer="Bosch")
    homebox.add_item("kettle", "Kettle", parent="loc-garage")

    assert await _names(homebox, "bosch drill") == ["Cordless drill"]
    assert await _names(homebox, "garage bosch") == ["Cordless drill"]
    assert await _names(homebox, "bosch kettle") == []


@pytest.mark.asyncio
async def test_typo_budgets_follow_word_length() -> None:
    homebox = FakeHomebox()
    homebox.add_item("cup", "Cup")
    homebox.add_item("hammer", "Hammer")
    homebox.add_item("screwdriver", "Screwdriver")

    # Each typo'd word comes first, so the last-word prefix rule doesn't apply to it.
    # Under 4 letters: no typos.
    assert await _names(homebox, "cip cup") == []
    assert await _names(homebox, "cup cup") == ["Cup"]
    # 4 to 7 letters: 1 edit (a swap of neighbours counts as one), not 2.
    assert await _names(homebox, "hamer hammer") == ["Hammer"]
    assert await _names(homebox, "hmamer hammer") == ["Hammer"]
    assert await _names(homebox, "hamr hammer") == []
    # 8 or more: 2 edits, not 3.
    assert await _names(homebox, "scrwdrivr screwdriver") == ["Screwdriver"]
    assert await _names(homebox, "scrwdrvr screwdriver") == []


@pytest.mark.asyncio
async def test_only_the_last_word_and_short_words_match_as_a_prefix() -> None:
    homebox = FakeHomebox()
    homebox.add_item("drill", "Cordless drill")

    assert await _names(homebox, "cordless dri") == ["Cordless drill"]
    assert await _names(homebox, "cor drill") == ["Cordless drill"]  # under 4 letters
    assert await _names(homebox, "cordl drill") == []  # a long word that isn't last must be whole
    assert await _names(homebox, "drill cordl") == ["Cordless drill"]
    # The last word, still being typed, tolerates a typo in what is typed so far.
    assert await _names(homebox, "drill crodl") == ["Cordless drill"]


@pytest.mark.asyncio
async def test_ranking_follows_the_field_weights() -> None:
    homebox = FakeHomebox()
    homebox.add_location("loc-bosch", "Bosch corner")
    homebox.add_item("notes", "Item in notes", notes="a bosch thing")
    homebox.add_item("location", "Item in location", parent="loc-bosch")
    homebox.add_item("make", "Item by make", manufacturer="Bosch")
    homebox.add_item("name", "Bosch item")
    homebox.add_item("custom", "Item with field", fields={"Warranty": "Bosch service"})

    result = await _search(homebox, "bosch")

    assert [hit.item.id for hit in result.hits][:3] == ["name", "make", "location"]
    assert {hit.item.id for hit in result.hits[3:]} == {"notes", "custom"}
    labels = {hit.item.id: (hit.match_field, hit.match_label) for hit in result.hits}
    assert labels == {
        "name": ("name", "Name"),
        "make": ("manufacturer", "Manufacturer"),
        "location": ("location", "Location"),
        "notes": ("notes", "Notes"),
        "custom": ("field", "Warranty"),
    }


@pytest.mark.asyncio
async def test_asset_id_tags_model_and_barcode_weigh_like_the_serial_above_the_location() -> None:
    homebox = FakeHomebox()
    homebox.add_tag("tag-x", "Makita")
    homebox.add_location("loc", "Makita shelf")
    homebox.add_item("location", "In location", parent="loc")
    homebox.add_item("tag", "Tagged", tags=("tag-x",))
    homebox.add_item("model", "Modelled", modelNumber="Makita 18V")
    homebox.add_item("barcode", "Scanned", fields={"Barcode": "makita-4002"})

    result = await _search(homebox, "makita")

    assert [hit.item.id for hit in result.hits][-1] == "location"
    by_id = {hit.item.id: hit.match_field for hit in result.hits}
    assert by_id == {"location": "location", "tag": "tags", "model": "model", "barcode": "barcode"}


@pytest.mark.asyncio
async def test_within_a_field_exact_beats_prefix_beats_fuzzy() -> None:
    homebox = FakeHomebox()
    homebox.add_item("fuzzy", "Lamb")  # 1 edit from "lamp"
    homebox.add_item("prefix", "Lamps")
    homebox.add_item("exact", "Lamp")

    assert [hit.item.id for hit in (await _search(homebox, "lamp")).hits] == ["exact", "prefix", "fuzzy"]


@pytest.mark.asyncio
async def test_gone_items_rank_below_every_item_that_is_not_gone() -> None:
    homebox = FakeHomebox()
    homebox.add_item("gone", "Drill", archived=True)
    homebox.add_item("weak", "Box", notes="the old dril is in here")

    result = await _search(homebox, "drill")

    assert [hit.item.id for hit in result.hits] == ["weak", "gone"]
    assert result.hits[0].score < result.hits[1].score


@pytest.mark.asyncio
async def test_a_long_note_gives_a_short_snippet_around_the_match() -> None:
    notes = ("Lorem ipsum dolor sit amet. " * 8) + "Moved here from the old flat in spring. " + ("Filler words. " * 10)
    result = await _search(_one("Box", notes=notes), "flat")

    hit = result.hits[0]
    assert hit.match_field == "notes"
    text = "".join(part.text for part in hit.snippet)
    assert text.startswith("…") and text.endswith("…")
    assert len(text) <= 82
    assert [part.text for part in hit.snippet if part.match] == ["flat"]


@pytest.mark.asyncio
async def test_the_index_follows_writes_between_searches() -> None:
    homebox = _one("Kettle")
    index = await _index(homebox)
    assert search(index, SearchQuery(q="drill")).hits == []

    homebox.edit("item", name="Drill")
    await index.refresh(homebox, "token")

    assert [hit.item.name for hit in search(index, SearchQuery(q="drill")).hits] == ["Drill"]


def _inventory(size: int) -> FakeHomebox:
    """``size`` items with realistic amounts of text: a name, a 20-word description, 40 words of
    notes, make, model, serial, asset ID, two Tags, a Barcode and another custom field, in a
    three-level location tree."""
    rng = random.Random(7)
    words = ["".join(rng.choices(string.ascii_lowercase, k=rng.randint(3, 10))) for _ in range(3000)]
    words += ["cordless", "drill", "bosch", "screwdriver"]

    def text(count: int) -> str:
        return " ".join(rng.choices(words, k=count)).capitalize()

    homebox = FakeHomebox()
    for room in range(5):
        homebox.add_location(f"r{room}", text(1))
        for shelf in range(5):
            homebox.add_location(f"r{room}s{shelf}", text(2), parent=f"r{room}")
            for box in range(4):
                homebox.add_location(f"r{room}s{shelf}b{box}", text(2), parent=f"r{room}s{shelf}")
    tags = [f"t{n}" for n in range(60)]
    for tag in tags:
        homebox.add_tag(tag, text(1))
    for n in range(size):
        homebox.add_item(
            f"i{n}",
            text(rng.randint(1, 4)),
            parent=rng.choice(list(homebox.locations)),
            tags=tuple(rng.sample(tags, 2)),
            archived=n % 50 == 0,
            fields={"Barcode": str(rng.randint(10**12, 10**13)), "Warranty": text(3)},
            description=text(20),
            notes=text(40),
            manufacturer=text(1),
            modelNumber=f"{rng.choice(words).upper()}-{rng.randint(10, 999)}",
            serialNumber=f"XK-{rng.randint(10, 99)}-{rng.randint(1000, 9999)}",
            assetId=f"000-{n % 1000:03d}",
        )
    return homebox


@pytest.mark.asyncio
@pytest.mark.perf
async def test_typing_over_2000_items_answers_well_within_a_200_ms_debounce() -> None:
    """Measured on a laptop (Python 3.14): each keystroke 1 to 5 ms; the first search after the
    index changed rebuilds the derived word lists, about 350 ms after a full build (every text new)
    and 50 ms after a single write. The bound below leaves CI a wide margin."""
    index = await _index(_inventory(2000))
    search(index, SearchQuery(q="warm"))  # the one-off rebuild after the build

    timings: dict[str, float] = {}
    for q in ["c", "co", "cor", "cord", "cordl", "cordless", "cordless d", "cordless dri", "cordless dril", "xk-2"]:
        started = time.perf_counter()
        result = search(index, SearchQuery(q=q))
        timings[q] = (time.perf_counter() - started) * 1000
        assert result.total > 0, q

    assert max(timings.values()) < 50, timings
