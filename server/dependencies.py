"""FastAPI dependencies for dependency injection."""

from __future__ import annotations

import asyncio
import hashlib
import json
import threading
import time
from dataclasses import dataclass
from datetime import date
from functools import lru_cache
from pathlib import Path
from typing import TYPE_CHECKING, Annotated

import httpx
from fastapi import Depends, Header, HTTPException, UploadFile
from loguru import logger

from homebox_companion import HomeboxAuthError, HomeboxClient, settings

if TYPE_CHECKING:
    from homebox_companion.chat.session import ChatSession
    from homebox_companion.chat.store import SessionStoreProtocol
    from homebox_companion.core.persistent_settings import CustomFieldDefinition
    from homebox_companion.mcp.executor import ToolExecutor

from homebox_companion.ai.product_title import tidy_product_title
from homebox_companion.core.config import Settings
from homebox_companion.core.exceptions import LLMNotConfiguredError
from homebox_companion.core.field_preferences import FieldPreferences, load_field_preferences
from homebox_companion.core.persistent_settings import DATA_DIR
from homebox_companion.search import SearchIndex
from homebox_companion.search.embedder import Embedder
from homebox_companion.search.embedding_model import default_model_dir
from homebox_companion.search.indexes import SearchIndexes
from homebox_companion.search.snapshot import SNAPSHOT_DIR
from server.services.asset_id_reader import AssetIdReader
from server.services.barcode_lookup import BARCODE_LOOKUP_CACHE_FILE, BarcodeLookup, Product
from server.services.borrowers import BORROWERS_FILE, Borrowers
from server.services.catch_all import CATCH_ALL_FILE, CatchAllLocations
from server.services.cleanup import Cleanup
from server.services.dismissals import DISMISSALS_FILE, Dismissals
from server.services.location_asset_ids import read_location_asset_ids
from server.services.printer_settings import CeilingCheck, PrinterSettingsService, get_ceiling_check


class ClientHolder:
    """Manages the lifecycle of the shared HomeboxClient instance.

    This class provides explicit lifecycle management for the HTTP client,
    making it easier to configure for testing and multi-worker deployments.

    Usage:
        # In app lifespan:
        client = HomeboxClient(base_url=settings.api_url)
        client_holder.set(client)
        yield
        await client_holder.close()

        # In tests:
        client_holder.set(mock_client)
        # ... run tests ...
        client_holder.reset()

    Note:
        In multi-worker deployments (e.g., uvicorn --workers N), each worker
        maintains its own ClientHolder instance. This is the expected behavior
        for async HTTP clients, as httpx.AsyncClient is not thread-safe.
    """

    def __init__(self) -> None:
        self._client: HomeboxClient | None = None

    def set(self, client: HomeboxClient) -> None:
        """Set the shared client instance.

        Args:
            client: The HomeboxClient instance to use.
        """
        self._client = client

    def get(self) -> HomeboxClient:
        """Get the shared client instance.

        Returns:
            The shared HomeboxClient instance.

        Raises:
            HTTPException: If the client has not been initialized.
        """
        if self._client is None:
            raise HTTPException(status_code=500, detail="Client not initialized")
        return self._client

    async def close(self) -> None:
        """Close the client and release resources."""
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    def reset(self) -> None:
        """Reset the holder without closing (for testing).

        Use this in tests to reset state between test cases.
        For normal shutdown, use close() instead.
        """
        self._client = None


# Singleton holder instance - each worker gets its own
client_holder = ClientHolder()


class SessionStoreHolder:
    """Manages the lifecycle of the shared session store.

    Similar to ClientHolder, this provides explicit lifecycle management
    for the session store, enabling testing and future backend swaps.

    Usage:
        # In app lifespan:
        session_store_holder.set(MemorySessionStore())
        yield
        # No cleanup needed for memory store

        # In tests:
        session_store_holder.set(mock_store)
        # ... run tests ...
        session_store_holder.reset()
    """

    def __init__(self) -> None:
        self._store: SessionStoreProtocol | None = None

    def set(self, store: SessionStoreProtocol) -> None:
        """Set the shared store instance.

        Args:
            store: The session store instance to use.
        """
        self._store = store

    def get(self) -> SessionStoreProtocol:
        """Get the shared store instance, creating default if needed.

        Returns:
            The shared session store instance.
        """
        if self._store is None:
            from homebox_companion.chat.store import MemorySessionStore

            self._store = MemorySessionStore()
            logger.debug("Created default MemorySessionStore")
        return self._store

    def reset(self) -> None:
        """Reset the holder (for testing).

        Use this in tests to reset state between test cases.
        """
        self._store = None


# Singleton session store holder
session_store_holder = SessionStoreHolder()


async def _search_index_for_tools(client: HomeboxClient, token: str) -> SearchIndex:
    """The group's search index for the chat tools (``search_items``, ``list_items``)."""
    return await get_search_indexes().for_token(client, token)


class ToolExecutorHolder:
    """Manages the shared ToolExecutor instance.

    This makes the ToolExecutor a singleton, ensuring that schema caching
    is effective across requests rather than being recreated per-request.

    The holder tracks the client reference to ensure the executor is
    recreated if the client changes (important for testing).

    Usage:
        # Get executor (auto-creates if needed):
        executor = tool_executor_holder.get(client)

        # In tests:
        tool_executor_holder.reset()
    """

    def __init__(self) -> None:
        self._executor: ToolExecutor | None = None
        self._client_id: int | None = None  # Track client identity

    def get(self, client: HomeboxClient) -> ToolExecutor:
        """Get or create the shared executor instance.

        If the client reference has changed (e.g., during testing),
        the executor is recreated with the new client.

        Args:
            client: HomeboxClient for tool execution.

        Returns:
            The shared ToolExecutor instance.
        """
        from homebox_companion.mcp.executor import ToolExecutor
        from server.services.item_state_tools import ItemStateTools
        from server.services.location_tools import LocationTools
        from server.services.tag_tools import TagTools

        current_client_id = id(client)

        # Recreate executor if client has changed
        if self._executor is None or self._client_id != current_client_id:
            if self._executor is not None:
                logger.debug("Client changed, recreating ToolExecutor")
            self._executor = ToolExecutor(
                client,
                item_states=ItemStateTools(get_borrowers),
                locations=LocationTools(get_catch_all),
                tags=TagTools(),
                search_index=_search_index_for_tools,
            )
            self._client_id = current_client_id
            logger.debug("Created shared ToolExecutor instance")

        return self._executor

    def reset(self) -> None:
        """Reset the holder (for testing).

        Use this in tests to reset state between test cases.
        """
        self._executor = None
        self._client_id = None


# Singleton tool executor holder
tool_executor_holder = ToolExecutorHolder()


def _create_embedder(config: Settings) -> Embedder:
    model_dir = Path(config.search_model_dir) if config.search_model_dir.strip() else default_model_dir()
    return Embedder(model_dir, enabled=config.search_semantic)


class EmbedderHolder:
    """Holds the shared embedder behind "Maybe you meant" (ADR 0003).

    ``start_embedder`` sets it at startup. Without a startup (tests, scripts) ``get`` creates one
    from the settings, which loads the model on first use.
    """

    def __init__(self) -> None:
        self._embedder: Embedder | None = None

    def set(self, embedder: Embedder) -> None:
        self._embedder = embedder

    def get(self) -> Embedder:
        if self._embedder is None:
            self._embedder = _create_embedder(settings)
        return self._embedder

    def reset(self) -> None:
        """Forget the embedder (for testing)."""
        self._embedder = None


embedder_holder = EmbedderHolder()


async def start_embedder(config: Settings = settings) -> Embedder:
    """Create the shared embedder and load its model off the event loop.

    Never raises: a turned-off or broken model leaves the embedder unavailable with a reason.
    """
    embedder = _create_embedder(config)
    await asyncio.to_thread(embedder.load)
    embedder_holder.set(embedder)
    return embedder


def get_embedder() -> Embedder:
    """The shared embedder; check ``available`` (and ``reason``) before embedding.

    Can be overridden in tests using app.dependency_overrides[get_embedder].
    """
    return embedder_holder.get()


class TokenValidator:
    """Validates tokens against Homebox with in-memory TTL cache.

    On first use of a token, calls Homebox's ``GET /users/self`` to verify it.
    Valid tokens are cached (by hash) so subsequent requests skip the check.
    Cache entries expire after ``ttl`` seconds, forcing re-validation.

    Thread-safety: Uses a lock to protect the cache dict, matching the
    pattern used by ``MemorySessionStore``.
    """

    # Default TTL: 5 minutes
    _DEFAULT_TTL = 5 * 60
    # Cleanup interval: sweep expired entries at most once per 5 minutes
    _CLEANUP_INTERVAL = 300

    def __init__(self, ttl: int | None = None) -> None:
        self._ttl = ttl or self._DEFAULT_TTL
        self._cache: dict[str, float] = {}  # token_hash -> validated_at
        self._lock = threading.Lock()
        self._last_cleanup: float = time.time()

    @staticmethod
    def _hash(token: str) -> str:
        return hashlib.sha256(token.encode()).hexdigest()[:16]

    def _maybe_cleanup_expired(self) -> None:
        """Sweep expired entries. Caller must hold self._lock."""
        now = time.time()
        if now - self._last_cleanup < self._CLEANUP_INTERVAL:
            return
        self._last_cleanup = now
        expired = [k for k, ts in self._cache.items() if now - ts > self._ttl]
        for k in expired:
            del self._cache[k]
        if expired:
            logger.debug(f"Token cache: cleaned up {len(expired)} expired entries")

    def is_cached(self, token: str) -> bool:
        """Check if a token is in the valid cache and not expired."""
        key = self._hash(token)
        with self._lock:
            self._maybe_cleanup_expired()
            ts = self._cache.get(key)
            if ts is None:
                return False
            if time.time() - ts > self._ttl:
                del self._cache[key]
                return False
            return True

    def mark_valid(self, token: str) -> None:
        """Cache a token as validated."""
        key = self._hash(token)
        with self._lock:
            self._cache[key] = time.time()

    def reset(self) -> None:
        """Clear all cached validations."""
        with self._lock:
            self._cache.clear()


# Singleton token validator — TTL configurable via HBC_TOKEN_CACHE_TTL
token_validator = TokenValidator(ttl=settings.token_cache_ttl)


# =============================================================================
# CORE DEPENDENCIES (defined first so they can be used in Depends())
# =============================================================================


def get_client() -> HomeboxClient:
    """Get the shared Homebox client.

    This is a FastAPI dependency that returns the shared client instance.
    Can be overridden in tests using app.dependency_overrides[get_client].
    """
    return client_holder.get()


def get_asset_id_reader(client: Annotated[HomeboxClient, Depends(get_client)]) -> AssetIdReader:
    """Get a reader for Homebox's highest asset IDs and who holds an asset ID.

    Can be overridden in tests using app.dependency_overrides[get_asset_id_reader].
    """
    return AssetIdReader(client)


@lru_cache(maxsize=1)
def get_barcode_lookup() -> BarcodeLookup:
    """The process-wide product barcode lookup, caching in the data directory.

    Can be overridden in tests using app.dependency_overrides[get_barcode_lookup].
    """
    return BarcodeLookup(DATA_DIR / BARCODE_LOOKUP_CACHE_FILE, tidy=_tidy_lookup_title)


async def _tidy_lookup_title(product: Product) -> str:
    """A looked-up product title as the AI would name the item, with the person's preferences.

    Empty without an API key (no model is configured): the lookup answers at once with the raw title.
    """
    from homebox_companion.core.llm_utils import resolve_llm_credentials

    if not resolve_llm_credentials().api_key:
        return ""
    preferences = load_field_preferences()
    language = preferences.output_language
    return await tidy_product_title(
        product.title,
        brand=product.brand,
        customizations=preferences.get_effective_customizations(),
        output_language=None if language.lower() == "english" else language,
    )


@lru_cache(maxsize=1)
def get_borrowers() -> Borrowers:
    """The process-wide Borrower list, kept in the data directory.

    Can be overridden in tests using app.dependency_overrides[get_borrowers].
    """
    return Borrowers(DATA_DIR / BORROWERS_FILE)


@lru_cache(maxsize=1)
def get_catch_all() -> CatchAllLocations:
    """The process-wide Catch-all location flags, kept in the data directory.

    Can be overridden in tests using app.dependency_overrides[get_catch_all].
    """
    return CatchAllLocations(DATA_DIR / CATCH_ALL_FILE)


@lru_cache(maxsize=1)
def get_dismissals() -> Dismissals:
    """The process-wide Dismissals, kept in the data directory.

    Can be overridden in tests using app.dependency_overrides[get_dismissals].
    """
    return Dismissals(DATA_DIR / DISMISSALS_FILE)


def get_cleanup(
    dismissals: Annotated[Dismissals, Depends(get_dismissals)],
    catch_all: Annotated[CatchAllLocations, Depends(get_catch_all)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    token: Annotated[str, Depends(get_token)],
) -> Cleanup:
    """The problems service over the process-wide stores (its result cache lives with the dismissal
    store); the request's Homebox access reads the locations' asset IDs for Shared asset ID."""
    return Cleanup(dismissals, catch_all, lambda: read_location_asset_ids(client, token))


async def get_token(
    authorization: Annotated[str | None, Header()] = None,
) -> str:
    """Extract bearer token from Authorization header.

    Validated tokens are cached with a TTL (HBC_TOKEN_CACHE_TTL) so repeat
    requests skip the Homebox re-check, which avoids the false 401s caused by
    network blips during per-request pre-validation (the root cause of issue
    #117). Set HBC_AUTH_DISABLED=true to skip companion-side re-validation
    entirely — the token is still forwarded to Homebox on every API call.

    When HBC_HOMEBOX_API_KEY is set (single-user mode), the configured API key
    is always returned regardless of the Authorization header, so the login
    page and per-request token handling can be skipped entirely.
    """
    if settings.skip_login:
        return settings.homebox_api_key.strip()

    if not authorization:
        raise HTTPException(status_code=401, detail="Authorization header required")
    if not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Invalid authorization format")

    raw_token = authorization[7:].strip()
    if not raw_token:
        raise HTTPException(status_code=401, detail="Bearer token required")

    # Skip companion-side re-validation when disabled (token still forwarded to Homebox)
    if settings.auth_disabled:
        return raw_token

    # Check cache first — skip Homebox call if recently validated
    if token_validator.is_cached(raw_token):
        return raw_token

    # Validate against Homebox
    client = get_client()
    if client and await client.validate_token(raw_token):
        token_validator.mark_valid(raw_token)
        return raw_token

    raise HTTPException(status_code=401, detail="Invalid or expired token")


@lru_cache(maxsize=1)
def get_search_indexes() -> SearchIndexes:
    """Every group's search index, with snapshots in the data directory (beside settings.yaml).

    The app makes its ``write_through`` the Homebox client's write listener (``server/app.py``); the
    vectors for Maybe you meant come from the shared embedder (``embedder_holder``).
    """
    return SearchIndexes(DATA_DIR / SNAPSHOT_DIR, embedder=embedder_holder.get)


# =============================================================================
# COMPOSITE DEPENDENCIES (depend on core dependencies above)
# =============================================================================


async def get_search_index(
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    indexes: Annotated[SearchIndexes, Depends(get_search_indexes)],
) -> SearchIndex:
    """The search index of the group this request acts on (``X-Group-Id``, else the user's default).

    Can be overridden in tests using app.dependency_overrides[get_search_index].
    """
    return await indexes.for_token(client, token)


def get_printer_settings(
    token: Annotated[str, Depends(get_token)],
    reader: Annotated[AssetIdReader, Depends(get_asset_id_reader)],
    ceiling: Annotated[CeilingCheck, Depends(get_ceiling_check)],
) -> PrinterSettingsService:
    """The printer settings, read and changed as this request's user."""
    return PrinterSettingsService(reader, token, ceiling)


def get_executor(
    client: Annotated[HomeboxClient, Depends(get_client)],
) -> ToolExecutor:
    """Get the shared ToolExecutor.

    This is a FastAPI dependency that returns the shared executor instance.
    Can be overridden in tests using app.dependency_overrides[get_executor].
    """
    return tool_executor_holder.get(client)


def get_session(
    token: Annotated[str, Depends(get_token)],
) -> ChatSession:
    """Get the chat session for the current user.

    This is a FastAPI dependency that retrieves (or creates) the session
    for the authenticated user.

    Args:
        token: The user's auth token (from get_token dependency).

    Returns:
        The ChatSession for this user.
    """
    store = session_store_holder.get()
    return store.get(token)


def require_auth(token: Annotated[str, Depends(get_token)]) -> None:
    """Dependency that requires a bearer token without returning it.

    Use this when a route needs authentication but doesn't use the token directly.
    This avoids injecting unused dependencies and makes intent clear.

    Usage:
        @router.get("/protected", dependencies=[Depends(require_auth)])
        async def protected_route() -> dict:
            return {"status": "authenticated"}
    """
    # get_token extracts the bearer token; Homebox validates on actual API calls
    _ = token


def get_local_date(x_local_date: Annotated[str | None, Header()] = None) -> date:
    """Today on the user's device: the ``X-Local-Date: YYYY-MM-DD`` header every frontend request
    carries (``frontend/src/lib/api/client.ts``). Missing or malformed: the server's date.

    Item state (spec #40) uses it: a loan is overdue when Due back is before this day, and a Lend
    without a date starts on it.
    """
    try:
        return date.fromisoformat(x_local_date.strip()) if x_local_date else date.today()
    except ValueError:
        return date.today()


def require_llm_configured() -> str:
    """
    FastAPI dependency to ensure LLM is configured.

    Use this as a FastAPI dependency in endpoints that require LLM access.
    The returned key can be used directly or ignored if only validation is needed.

    Resolution order (same as LLM Router):
    1. PRIMARY profile from settings.yaml (configured via Settings UI)
    2. Environment variables (HBC_LLM_API_KEY or HBC_OPENAI_API_KEY)

    Returns:
        The configured LLM API key.

    Raises:
        LLMNotConfiguredError: 500 if LLM API key is not configured.
    """
    from homebox_companion.core.llm_utils import resolve_llm_credentials

    creds = resolve_llm_credentials()
    if not creds.api_key:
        raise LLMNotConfiguredError(
            "LLM API key not configured",
            user_message="LLM API key not configured. Configure a profile in Settings or set HBC_LLM_API_KEY.",
        )
    return creds.api_key


async def validate_file_size(file: UploadFile) -> bytes:
    """Read and validate file size against configured limit.

    Args:
        file: The uploaded file to validate.

    Returns:
        The file contents as bytes.

    Raises:
        HTTPException: If file exceeds size limit or is empty.
    """
    contents = await file.read()

    if not contents:
        raise HTTPException(status_code=400, detail="Empty file")

    max_size = settings.max_upload_size_bytes
    if len(contents) > max_size:
        max_mb = settings.max_upload_size_mb
        raise HTTPException(
            status_code=413,
            detail=f"File too large. Maximum size is {max_mb}MB",
        )

    return contents


async def validate_files_size(files: list[UploadFile]) -> list[tuple[bytes, str]]:
    """Read and validate multiple files against configured limit.

    Args:
        files: List of uploaded files to validate.

    Returns:
        List of tuples containing (file_bytes, content_type).

    Raises:
        HTTPException: If any file exceeds size limit or is empty.
    """
    results = []
    for file in files:
        contents = await validate_file_size(file)
        content_type = file.content_type or "application/octet-stream"
        results.append((contents, content_type))
    return results


async def get_tags_for_context(token: str) -> list[dict[str, str]]:
    """Fetch tags and format them for AI context.

    Args:
        token: The bearer token for authentication.

    Returns:
        List of tag dicts with 'id' and 'name' keys.

    Raises:
        HomeboxAuthError: If authentication fails (re-raised to caller).
        RuntimeError: If the API returns an unexpected error (not transient).
    """
    client = get_client()
    try:
        raw_tags = await client.list_tags(token)
        return [
            {"id": str(tag.get("id", "")), "name": str(tag.get("name", ""))}
            for tag in raw_tags
            if tag.get("id") and tag.get("name")
        ]
    except HomeboxAuthError:
        # Re-raise auth errors - session is invalid and caller needs to know
        logger.warning("Authentication failed while fetching tags for AI context")
        raise
    except (httpx.TimeoutException, httpx.NetworkError) as e:
        # Transient network errors: gracefully degrade - AI can work without tags
        logger.warning(
            f"Transient network error fetching tags for AI context: {type(e).__name__}. "
            "Continuing without tag suggestions.",
        )
        return []
    # Let other errors (RuntimeError from API, schema errors, etc.) propagate
    # to surface issues rather than silently degrading AI behavior


async def get_valid_tag_ids(token: str, client: HomeboxClient) -> set[str]:
    """Fetch valid tag IDs from Homebox as a set for O(1) validation.

    Used to filter out invalid/stale tag IDs before creating items.

    Args:
        token: The bearer token for authentication.
        client: The HomeboxClient instance.

    Returns:
        Set of valid tag ID strings, or empty set on failure.
    """
    try:
        raw_tags = await client.list_tags(token)
        return {str(tag.get("id")) for tag in raw_tags if tag.get("id")}
    except HomeboxAuthError:
        # Re-raise auth errors - caller needs to handle
        raise
    except Exception as e:
        # Non-fatal: log and return empty set - items will be created without tags
        logger.warning(f"Failed to fetch tags for validation: {e}")
        return set()


# =============================================================================
# VISION CONTEXT - Bundles all context needed for vision endpoints
# =============================================================================


@dataclass
class VisionContext:
    """Context bundle for vision AI endpoints.

    This dataclass consolidates all the common context needed by vision
    endpoints, reducing boilerplate and ensuring field preferences are
    only loaded once per request.

    Attributes:
        token: Bearer token for Homebox API authentication.
        tags: List of available tags for AI context.
        field_preferences: Custom field instructions dict, or None if no customizations.
        output_language: Configured output language, or None for default (English).
        default_tag_id: ID of tag to auto-add, or None.
        custom_fields: User-defined custom field definitions for AI detection.
    """

    token: str
    tags: list[dict[str, str]]
    field_preferences: dict[str, str] | None
    output_language: str | None
    default_tag_id: str | None
    custom_fields: list[CustomFieldDefinition]


async def get_vision_context(
    authorization: Annotated[str | None, Header()] = None,
    x_field_preferences: Annotated[str | None, Header()] = None,
) -> VisionContext:
    """FastAPI dependency that loads all vision endpoint context.

    This dependency:
    1. Extracts and validates the auth token
    2. Fetches tags for AI context
    3. Loads field preferences (from header in demo mode, or from file/env)

    Args:
        authorization: The Authorization header value.
        x_field_preferences: Optional JSON-encoded field preferences (for demo mode).

    Returns:
        VisionContext with all required data for vision endpoints.
    """
    token = await get_token(authorization)

    # Load field preferences from header if provided (demo mode), otherwise from file
    if x_field_preferences:
        logger.debug("Using field preferences from X-Field-Preferences header (demo mode)")
        try:
            prefs_dict = json.loads(x_field_preferences)
            # Filter out None values - let model defaults fill in missing fields
            filtered = {k: v for k, v in prefs_dict.items() if v is not None}
            prefs = FieldPreferences.model_validate(filtered)
        except (json.JSONDecodeError, ValueError) as e:
            logger.warning(f"Invalid field preferences in header, ignoring: {e}")
            prefs = load_field_preferences()
    else:
        prefs = load_field_preferences()

    # Determine output language (None means use default English)
    output_language = None if prefs.output_language.lower() == "english" else prefs.output_language

    # Load custom field definitions from persistent settings
    from homebox_companion.core.persistent_settings import get_settings

    persistent = get_settings()

    return VisionContext(
        token=token,
        tags=await get_tags_for_context(token),
        # get_effective_customizations returns all prompt fields
        field_preferences=prefs.get_effective_customizations(),
        output_language=output_language,
        default_tag_id=prefs.default_tag_id,
        custom_fields=persistent.custom_fields,
    )
