# Local embedding model for "Maybe you meant"

The fuzzy index (ADR 0001) finds misspellings, but not meaning: "Wasserkocher" doesn't find a kettle, and "something to cut wood" doesn't find a saw. When a search turns up fewer than 5 hits, the companion therefore shows up to 5 "Maybe you meant" items, found by comparing embeddings, automatically and with no button. The embeddings come from a small multilingual model that ships inside the Docker image and runs on the server's CPU. Each item's vector (from its name, Tags, description, manufacturer, model and last location segment) is stored in the index snapshot and recomputed only when that text changes. A search with no AI provider configured, or with no network, still gets meaning-based matches. `HBC_SEARCH_SEMANTIC=false` turns the feature off.

## Considered Options

- **An opt-in "Ask AI" button** that has the LLM expand the query into terms (decided first in "What's missing from finding things?"): dropped, because a button you have to think of pressing rarely gets pressed. The items are already on the server, so a local comparison can offer the likely ones by itself.
- **A hosted embedding model through LiteLLM** (e.g. `text-embedding-3-small`): rejected, because it adds a second provider setting, a call on every thin search, and a dependency on the provider offering embeddings at all.
- **Downloading the model on first start into the data dir**: rejected in favour of baking it in, so search works fully from the first start and offline.

## Consequences

- The image grows by the model's size on both amd64 and arm64, and the runtime (e.g. ONNX) has to have wheels for the image's Python version.
- Changing the model invalidates every stored vector, and the next refresh re-embeds the whole inventory.
