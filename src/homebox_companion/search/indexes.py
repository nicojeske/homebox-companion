"""Every group's search index: one ``SearchIndex`` per Homebox group, built and refreshed with
the token of whoever is using the app (ADR 0001). Single-user mode (``HBC_HOMEBOX_API_KEY``) has
just the API key's group.

The server keeps one ``SearchIndexes`` (``server.dependencies.get_search_indexes``) and makes its
``write_through`` the client's write listener, so every companion write updates the index.
"""

from __future__ import annotations

from pathlib import Path
from typing import TYPE_CHECKING

from .index import SearchIndex
from .snapshot import snapshot_path
from .vectors import EmbedderSource, no_embedder

if TYPE_CHECKING:
    from ..homebox.client import HomeboxClient, HomeboxWrite


class SearchIndexes:
    """The indexes by group id, each loaded from its snapshot in ``directory`` on first use;
    ``embedder`` gives the embedder their vectors (Maybe you meant) come from."""

    def __init__(self, directory: Path, *, embedder: EmbedderSource = no_embedder) -> None:
        self.directory = directory
        self.embedder = embedder
        self._indexes: dict[str, SearchIndex] = {}

    def get(self, group_id: str) -> SearchIndex:
        if group_id not in self._indexes:
            self._indexes[group_id] = SearchIndex.load(
                group_id, snapshot_path(self.directory, group_id), embedder=self.embedder
            )
        return self._indexes[group_id]

    async def for_token(self, client: HomeboxClient, token: str) -> SearchIndex:
        """The index of the group this token's requests act on (see ``current_group_id``)."""
        return self.get(await client.current_group_id(token))

    async def write_through(self, client: HomeboxClient, token: str, write: HomeboxWrite) -> None:
        """The client's write listener: one companion write into its group's index, at once."""
        index = await self.for_token(client, token)
        await index.apply(client, token, write)

    async def save_all(self) -> None:
        """Save every index changed since its last save (at shutdown)."""
        for index in self._indexes.values():
            await index.save()
