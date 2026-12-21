"""Pydantic request/response schemas for the API."""

from .auth import LoginRequest, LoginResponse
from .locations import LocationCreate, LocationPatch
from .vision import (
    AdvancedItemDetails,
    CorrectedItemResponse,
    CorrectionResponse,
    DetectedItemResponse,
    DetectionResponse,
    ItemBaseMixin,
    ItemExtendedFieldsMixin,
)

__all__ = [
    # Auth
    "LoginRequest",
    "LoginResponse",
    # Locations
    "LocationCreate",
    "LocationPatch",
    # Vision - Base mixins
    "ItemBaseMixin",
    "ItemExtendedFieldsMixin",
    # Vision - Detection
    "DetectedItemResponse",
    "DetectionResponse",
    "AdvancedItemDetails",
    # Vision - Correction
    "CorrectedItemResponse",
    "CorrectionResponse",
]
