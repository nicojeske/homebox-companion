"""The bearer token every authenticated route takes (``server/dependencies.get_token``)."""

from __future__ import annotations

import asyncio

import pytest
from fastapi import HTTPException

from server.dependencies import get_token


@pytest.mark.parametrize("header", ["Bearer ", "Bearer    "])
def test_an_empty_bearer_token_is_unauthorized(header: str) -> None:
    with pytest.raises(HTTPException) as refused:
        asyncio.run(get_token(header))

    assert refused.value.status_code == 401
