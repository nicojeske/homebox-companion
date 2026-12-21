"""One-call item save for Quick-add (spec #42, ticket #108).

- ``POST /items/quick-add``: create one item from the draft, all or nothing. See
  ``server/services/quick_add.py``. The batch create (``POST /items``) stays for onboarding.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends

from homebox_companion import HomeboxClient
from server.services.asset_id_reader import AssetIdReader
from server.services.quick_add import save_quick_add

from ..dependencies import get_asset_id_reader, get_client, get_token, get_valid_tag_ids
from ..schemas.quick_add import QuickAddRequest, QuickAddResponse

router = APIRouter()


@router.post("/items/quick-add")
async def quick_add_item(
    request: QuickAddRequest,
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    asset_ids: Annotated[AssetIdReader, Depends(get_asset_id_reader)],
) -> QuickAddResponse:
    """Create one item: 422 for a refused Asset ID or barcode, 409 when the tag to move is no longer held,
    502 (nothing kept in Homebox) when Homebox fails."""
    return await save_quick_add(client, asset_ids, token, request, await get_valid_tag_ids(token, client))
