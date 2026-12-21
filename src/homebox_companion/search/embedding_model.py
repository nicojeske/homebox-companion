"""Which embedding model "Maybe you meant" uses, where its files live, and how to fetch them (ADR 0003).

Standard library only: the Docker build runs this file on its own to bake the model into the
image (``python embedding_model.py /app/models/embedding``). For local development, fetch the
model once into the default cache directory with::

    uv run python -m homebox_companion.search.embedding_model

Changing the model means changing ``REVISION`` / ``FILES`` and ``MODEL_ID`` together: the index
re-embeds every item when ``MODEL_ID`` changes.
"""

from __future__ import annotations

import hashlib
import os
import sys
import urllib.request
from pathlib import Path

MODEL_NAME = "paraphrase-multilingual-MiniLM-L12-v2"
# The ONNX export of sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2, int8 quantized
# (one file for amd64 and arm64), pinned to a revision.
REPOSITORY = "Xenova/paraphrase-multilingual-MiniLM-L12-v2"
REVISION = "2c4055b12046f11709e9df2c122e59ffbdc2f900"
BASE_URL = f"https://huggingface.co/{REPOSITORY}/resolve/{REVISION}"

# Stored next to every item vector: a different id means the vectors are stale.
MODEL_ID = f"{MODEL_NAME}@{REVISION[:7]}-int8"
DIMENSION = 384

MODEL_FILE = "model.onnx"
TOKENIZER_FILE = "tokenizer.json"
# Local name -> (path in the repository, sha256)
FILES: dict[str, tuple[str, str]] = {
    MODEL_FILE: ("onnx/model_quantized.onnx", "66fc00f5f29afcaff34092e1bdd20008ca3918265a82fb9695a551e510cc4ebc"),
    TOKENIZER_FILE: ("tokenizer.json", "b60b6b43406a48bf3638526314f3d232d97058bc93472ff2de930d43686fa441"),
}


def default_model_dir() -> Path:
    """Where a development checkout keeps the model: the user's cache, outside the repository."""
    cache = os.environ.get("XDG_CACHE_HOME") or str(Path.home() / ".cache")
    return Path(cache) / "homebox-companion" / "embedding" / MODEL_ID


def fetch(dest: Path, *, base_url: str = BASE_URL, files: dict[str, tuple[str, str]] = FILES) -> None:
    """Download the model files into ``dest`` and check their sha256.

    A file whose checksum doesn't match is not kept, and the call raises ``ValueError``.
    Files already present with the right checksum are not downloaded again.
    """
    dest.mkdir(parents=True, exist_ok=True)
    for name, (remote, sha256) in files.items():
        target = dest / name
        if target.is_file() and _sha256(target) == sha256:
            continue
        partial = target.with_name(target.name + ".part")
        with urllib.request.urlopen(f"{base_url}/{remote}", timeout=120) as response, partial.open("wb") as out:
            while chunk := response.read(1 << 20):
                out.write(chunk)
        actual = _sha256(partial)
        if actual != sha256:
            partial.unlink()
            raise ValueError(f"{remote}: sha256 {actual} does not match the pinned {sha256}")
        partial.replace(target)


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as f:
        while chunk := f.read(1 << 20):
            digest.update(chunk)
    return digest.hexdigest()


if __name__ == "__main__":
    target_dir = Path(sys.argv[1]) if len(sys.argv) > 1 else default_model_dir()
    fetch(target_dir)
    print(f"{MODEL_ID} is in {target_dir}")
