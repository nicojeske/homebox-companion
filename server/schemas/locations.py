"""Location request/response schemas."""

from pydantic import BaseModel


class LocationCreate(BaseModel):
    """Request body for creating a location."""

    name: str
    description: str = ""
    parent_id: str | None = None


class LocationPatch(BaseModel):
    """Request body for changing a location: only what is given changes.

    ``parent_id`` given as ``null`` moves the location to the top level; left out, the parent
    stays (``model_fields_set`` tells the two apart). ``catch_all`` flags or unflags the Catch-all
    location (kept in the companion, not in Homebox); left out, the flag stays.
    """

    name: str | None = None
    description: str | None = None
    parent_id: str | None = None
    catch_all: bool | None = None
