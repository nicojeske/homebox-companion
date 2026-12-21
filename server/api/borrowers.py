"""The Borrower list (spec #40): suggestions for the Lend sheet, and removing a name.

- ``GET /borrowers?q=``: names containing ``q`` (all when blank), most recently used first.
  The first read seeds the list from Homebox's current ``Lent to`` values.
- ``DELETE /borrowers?name=``: drops the name from the list only (items lent to it keep it).
Names are added by lending (``POST /items/{id}/state/lend``).
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response
from pydantic import BaseModel

from homebox_companion import HomeboxClient
from server.services.borrowers import Borrowers
from server.services.companion_fields import LENT_TO_FIELD

from ..dependencies import get_borrowers, get_client, get_token

router = APIRouter()


class BorrowerSuggestions(BaseModel):
    names: list[str]


def _seed(client: HomeboxClient, token: str):  # noqa: ANN202
    async def seed() -> list[str]:
        return await client.get_field_values(token, LENT_TO_FIELD)

    return seed


@router.get("/borrowers")
async def list_borrowers(
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    borrowers: Annotated[Borrowers, Depends(get_borrowers)],
    q: str = "",
) -> BorrowerSuggestions:
    """Suggestions for who an item is lent to."""
    return BorrowerSuggestions(names=await borrowers.suggest(q, _seed(client, token)))


@router.delete("/borrowers", status_code=204)
async def remove_borrower(
    token: Annotated[str, Depends(get_token)],
    client: Annotated[HomeboxClient, Depends(get_client)],
    borrowers: Annotated[Borrowers, Depends(get_borrowers)],
    name: Annotated[str, Query(min_length=1)],
) -> Response:
    """Remove a name from the list; items lent to it keep it."""
    await borrowers.remove(name, _seed(client, token))
    return Response(status_code=204)
