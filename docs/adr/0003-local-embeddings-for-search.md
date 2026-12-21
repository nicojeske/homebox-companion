# Local embedding model for "Maybe you meant"

The fuzzy index (ADR 0001) finds misspellings, but not meaning: "Wasserkocher" doesn't find a kettle, and "something to cut wood" doesn't find a saw. When a search turns up fewer than 5 hits, the companion therefore shows up to 5 "Maybe you meant" items, found by comparing embeddings, automatically and with no button. The embeddings come from a small multilingual model that ships inside the Docker image and runs on the server's CPU. Each item's vector (from its name, Tags, description, manufacturer, model and last location segment) is stored in the index snapshot and recomputed only when that text changes. A search with no AI provider configured, or with no network, still gets meaning-based matches. `HBC_SEARCH_SEMANTIC=false` turns the feature off.

## Considered Options

- **An opt-in "Ask AI" button** that has the LLM expand the query into terms (decided first in "What's missing from finding things?"): dropped, because a button you have to think of pressing rarely gets pressed. The items are already on the server, so a local comparison can offer the likely ones by itself.
- **A hosted embedding model through LiteLLM** (e.g. `text-embedding-3-small`): rejected, because it adds a second provider setting, a call on every thin search, and a dependency on the provider offering embeddings at all.
- **Downloading the model on first start into the data dir**: rejected in favour of baking it in, so search works fully from the first start and offline.

## Consequences

- The image grows by the model's size on both amd64 and arm64, and the runtime (e.g. ONNX) has to have wheels for the image's Python version.
- Changing the model invalidates every stored vector, and the next refresh re-embeds the whole inventory.

## Model, runtime and floor (measured 2026-12-21, ticket #95)

**Chosen:** `paraphrase-multilingual-MiniLM-L12-v2`, the int8-quantized ONNX export (`Xenova/paraphrase-multilingual-MiniLM-L12-v2`, `onnx/model_quantized.onnx`, pinned to revision `2c4055b` and checked by sha256), run with **ONNX Runtime directly** plus `tokenizers`, mean pooling and L2 normalisation. Vectors have **384** dimensions. **Similarity floor: 0.45** (cosine; measured at 0.36, raised after the live review, see below). The model id stored with the vectors is `paraphrase-multilingual-MiniLM-L12-v2@2c4055b-int8`.

How it was measured: a sample inventory of 30 English items (plus one German, "Bohrhammer"), each embedded as name · Tags · description · manufacturer · model · location, the composition this spec stores; 21 queries with a known right item (mostly German to English, a few descriptions) and 15 with none ("piano", "Banane", "xyzzy", …); 1,000 such item texts for the timing, on a Ryzen 9 9950X3D under other load, ONNX Runtime 1.32, Python 3.14.

| Candidate (ONNX file) | Model files | 1,000 items (4 / 1 threads) | One query | "Wasserkocher" → Electric kettle | "Akkuschrauber" → Cordless drill | "something to cut wood" → Hand saw | Right item in top 5 | Best score of a no-match query |
|---|---|---|---|---|---|---|---|---|
| MiniLM-L12, fp32 | 466 MB | 1.7 s / 4.8 s | 1.7 ms | rank 4 (0.37) | rank 1 (0.51) | rank 1 (0.59) | 17 / 21 | 0.47 (median 0.29) |
| **MiniLM-L12, int8** | **130 MB** | **0.7 s / 1.9 s** | **0.6 ms** | **rank 2 (0.39)** | **rank 1 (0.52)** | **rank 1 (0.58)** | **17 / 21** | **0.47 (median 0.30)** |
| e5-small, fp32 | 466 MB | 1.7 s / 5.0 s | 1.9 ms | rank 10 (0.78) | rank 1 (0.83) | rank 1 (0.84) | 15 / 21 | 0.84 (median 0.81) |
| e5-small, int8 | 130 MB | 0.7 s / 2.0 s | 1.1 ms | rank 11 (0.78) | rank 1 (0.83) | rank 2 (0.84) | 17 / 21 | 0.84 (median 0.82) |

(e5 with its `query:` / `passage:` prefixes; `query:` on both sides changed nothing material.)

- **Model:** e5-small packs every score into 0.78 to 0.89, so a query with no right item scores as high as one with a right item and no floor separates them; it also misses "Wasserkocher". MiniLM spreads the scores (right items 0.39 to 0.78, no-match queries mostly below 0.35), so a floor works.
- **int8 over fp32:** the same hits at a quarter of the size and about twice the speed on few threads. The int8 file is one ONNX graph for amd64 and arm64.
- **One text per run:** the int8 model quantizes activations per run, so a text batched with others comes out slightly different (cosine 0.99) from the same text alone. The embedder runs each text alone, so an item's vector depends only on its text. That costs little: 1,000 items in 1.0 s (4 threads), 1.9 s (1 thread). The final check with this embedder puts Electric kettle at rank 1 for "Wasserkocher" (0.41), Cordless drill (0.53) and Hand saw (0.57) at rank 1 too.
- **Threads:** at most 4. 32 threads were slower than 4.
- **Floor 0.36:** of the 17 right items that reached the top 5, it keeps 16 (the lowest kept at 0.38 to 0.41, among them "Wasserkocher" → kettle at 0.41; "Heckenschere" → Garden shears at 0.34 is lost), and it drops everything for 10 of the 15 no-match queries ("xyzzy", "Banane", "unicorn", …). The other 5 still show a few loosely related items ("lawn mower" → Garden shears 0.45, "Geburtstagstorte" → Coffee machine 0.43). A floor high enough to drop those (0.48) also drops 7 of the 17 right items, so the label "Maybe you meant" carries the rest.
- **Floor raised to 0.45, codes skipped (2026-12-21, live review of spec #41):** on the seeded live inventory (items with little more than a name) almost every query with fewer than 5 hits showed noise between 0.36 and 0.45: "Wasserkocher" → Measuring Cups 0.40 and Bike Pump 0.37 beside Electric kettle 0.45 (0.51 with its location, 0.57 alone), "Akkuschrauber" → Mystery Adapter 0.36, "karcher" → Chef Knife, "XK22" → Mystery Adapter and Old Router. The user chose 0.45: the kettle stays, most noise goes. Some right items are lost either way ("Akkuschrauber" → Cordless Drill 0.30, "something to cut wood" → saw 0.28 are below any useful floor on name-only items). **A query with no word of 3 or more letters without a digit** (asset IDs, serials, barcodes, "m8") gets no Maybe you meant at all: a code has no meaning to look for, and its near neighbours were all noise (`query.MEANING_WORD_LETTERS`).
- **Runtime:** ONNX Runtime directly over fastembed. fastembed runs the same ONNX Runtime at the same speed, but has no `multilingual-e5-small` of its own, ships its own 235 MB MiniLM file, downloads models at first use by default and pins `onnxruntime` and `numpy` for us. Directly it is about 40 lines and three dependencies the image needs anyway: `onnxruntime`, `numpy`, `tokenizers` (already there through LiteLLM).
- **Image size (amd64, uncompressed, podman):** the model files add 130 MB, the new Python packages (`onnxruntime`, `numpy`, `flatbuffers`, `protobuf`) add 127 MB to the virtual environment. The image went from 714 MB to 934 MB, after also leaving uv's download cache out of it (it was about 300 MB). The existing `chown -R /app` stores the virtual environment twice, so the packages count twice in that figure.
- **Baked in:** a Docker stage on the build platform fetches the two files (`homebox_companion/search/embedding_model.py`, standard library only) and checks their sha256; the runtime image copies them to `/app/models/embedding` and sets `HBC_SEARCH_MODEL_DIR` to it. The image now also sets `UV_NO_SYNC=1`: `uv run` used to sync (and download the dev tools) at every first start, so the container could not start offline at all. With the model inside, an offline container starts and embeds a query.
- **arm64:** every runtime wheel resolves for `linux/aarch64` on Python 3.14 (`onnxruntime` 1.32 `cp314-manylinux_2_28_aarch64`, `numpy`, `tokenizers`), and the model stage runs on the build platform. Running the arm64 image was not tried here (no QEMU on the build host); the release workflow builds it with QEMU.
- Outside Docker the model is fetched once into the user's cache (`uv run python -m homebox_companion.search.embedding_model`); without it the embedder reports itself unavailable and the server starts as usual.

