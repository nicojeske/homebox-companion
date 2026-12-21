"""Tag request/response schemas."""

from pydantic import BaseModel, Field


class CreateTagRequest(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    description: str = ""
    color: str = ""


class RenameTagRequest(BaseModel):
    name: str = Field(min_length=1, max_length=255)


class RenamedTag(BaseModel):
    id: str
    name: str


class DeletedTag(BaseModel):
    removedFrom: int
    """How many items carried the Tag (Gone ones included) before it was deleted."""


class TagCarrier(BaseModel):
    id: str
    name: str


class TagCarriers(BaseModel):
    items: list[TagCarrier]
    """Every item that carries the Tag itself (Gone ones too), by name."""
