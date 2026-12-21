"""API routers aggregation."""

from fastapi import APIRouter

from .asset_id_move import router as asset_id_move_router
from .auth import router as auth_router
from .barcodes import router as barcodes_router
from .borrowers import router as borrowers_router
from .chat import router as chat_router
from .cleanup import router as cleanup_router
from .config import router as config_router
from .custom_fields import router as custom_fields_router
from .duplicates import router as duplicates_router
from .entities import router as entities_router
from .field_preferences import router as field_preferences_router
from .groups import router as groups_router
from .item_asset_id import router as item_asset_id_router
from .item_barcode import router as item_barcode_router
from .item_fill import router as item_fill_router
from .item_problems import router as item_problems_router
from .item_quick_add import router as item_quick_add_router
from .item_state import router as item_state_router
from .items import router as items_router
from .llm_profiles import router as llm_profiles_router
from .locations import router as locations_router
from .logs import router as logs_router
from .mcp import router as mcp_router
from .printer import router as printer_router
from .qr import router as qr_router
from .search import router as search_router
from .tags import router as tags_router
from .tools.vision import router as vision_router

# Main API router
api_router = APIRouter(prefix="/api")

# Include all sub-routers
api_router.include_router(asset_id_move_router, tags=["items"])
api_router.include_router(auth_router, tags=["auth"])
api_router.include_router(barcodes_router, tags=["barcode"])
api_router.include_router(borrowers_router, tags=["borrowers"])
api_router.include_router(chat_router, tags=["chat"])
api_router.include_router(cleanup_router, tags=["cleanup"])
api_router.include_router(config_router, tags=["config"])
api_router.include_router(custom_fields_router, tags=["settings"])
api_router.include_router(duplicates_router, tags=["items"])
api_router.include_router(entities_router, tags=["entities"])
api_router.include_router(field_preferences_router, tags=["settings"])
api_router.include_router(groups_router, tags=["groups"])
api_router.include_router(llm_profiles_router, tags=["llm"])
api_router.include_router(locations_router, tags=["locations"])
api_router.include_router(tags_router, tags=["tags"])
api_router.include_router(items_router, tags=["items"])
api_router.include_router(item_asset_id_router, tags=["items"])
api_router.include_router(item_barcode_router, tags=["items"])
api_router.include_router(item_fill_router, tags=["items"])
api_router.include_router(item_problems_router, tags=["items"])
api_router.include_router(item_quick_add_router, tags=["items"])
api_router.include_router(item_state_router, tags=["items"])
api_router.include_router(logs_router, tags=["logs"])
api_router.include_router(mcp_router, tags=["mcp"])
api_router.include_router(printer_router, tags=["printer"])
api_router.include_router(qr_router, tags=["qr"])
api_router.include_router(search_router, tags=["search"])
api_router.include_router(vision_router, prefix="/tools/vision", tags=["vision"])

__all__ = ["api_router"]
