"""Entity lookup schemas: who holds an asset ID, and what an entity ID is."""

from pydantic import BaseModel

from server.schemas.items import ItemPathSegment


class EntityHolder(BaseModel):
    """An item or location, as the scan router and the asset ID page show it.

    ``thumbnailId`` is the primary photo's attachment id; ``path`` the entity's
    location from the top-level room down, without the entity itself (empty when
    it has none, or when Homebox could not say).
    """

    id: str
    name: str
    isLocation: bool
    archived: bool = False
    assetId: str | None = None
    thumbnailId: str | None = None
    path: list[ItemPathSegment] = []


class AssetHoldersResponse(BaseModel):
    """Every holder of one asset ID (``NNN-NNN``): none, one, or two and more."""

    assetId: str
    holders: list[EntityHolder]
