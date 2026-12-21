"""Configuration API routes."""

import asyncio
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from homebox_companion import settings
from homebox_companion.core.llm_utils import resolve_llm_credentials
from homebox_companion.search.embedder import Embedder

from ..dependencies import get_embedder

router = APIRouter()


class SemanticSearchStatus(BaseModel):
    """Whether Search has "Maybe you meant" (the local embedding model, ADR 0003)."""

    available: bool
    reason: str | None = None
    """Why it is off, a sentence for Settings ("Turned off by HBC_SEARCH_SEMANTIC=false.",
    "The embedding model failed to load: …"); ``None`` while it is on."""


class ConfigResponse(BaseModel):
    """Safe configuration information for the frontend."""

    is_demo_mode: bool
    # Explicit demo mode from HBC_DEMO_MODE env var only (not URL detection).
    # Used for security-sensitive features like disabling chat.
    demo_mode_explicit: bool
    homebox_url: str
    llm_model: str
    update_check_enabled: bool
    image_quality: str
    log_level: str
    capture_max_images: int
    capture_max_file_size_mb: int
    skip_login: bool
    llm_configured: bool
    """An LLM API key is set (profile or env): the AI features can run."""
    search_semantic: SemanticSearchStatus


@router.get("/config", response_model=ConfigResponse)
async def get_config(embedder: Annotated[Embedder, Depends(get_embedder)]) -> ConfigResponse:
    """Return safe configuration information.

    This endpoint exposes non-sensitive configuration
    for display in the Settings page.
    """
    available = await asyncio.to_thread(lambda: embedder.available)  # loads the model if not yet done
    return ConfigResponse(
        is_demo_mode=settings.is_demo_mode,
        demo_mode_explicit=settings.demo_mode,
        homebox_url=settings.effective_link_base_url,
        llm_model=settings.effective_llm_model,
        update_check_enabled=not settings.disable_update_check,
        image_quality=settings.image_quality.value,
        log_level=settings.log_level,
        capture_max_images=settings.capture_max_images,
        capture_max_file_size_mb=settings.capture_max_file_size_mb,
        skip_login=settings.skip_login,
        llm_configured=bool(resolve_llm_credentials().api_key),
        search_semantic=SemanticSearchStatus(available=available, reason=embedder.reason),
    )
