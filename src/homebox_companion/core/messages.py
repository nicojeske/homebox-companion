"""The plain sentences a person reads when something fails: no status codes, dicts, endpoint
paths or whole long names. The technical detail belongs in the log."""

from __future__ import annotations

import httpx

from .exceptions import HomeboxCompanionError

HOMEBOX_GONE = "Homebox no longer has that"
HOMEBOX_REFUSED = "Homebox refused that"
HOMEBOX_FORBIDDEN = "Homebox refused that: you don't have access"
HOMEBOX_FAILED = "Homebox failed to do that. Try again"
HOMEBOX_SLOW = "Homebox took too long to answer"
HOMEBOX_UNREACHABLE = "Can't reach Homebox"
SESSION_EXPIRED = "Your session expired. Sign in again"

NAME_IN_MESSAGE = 40
"""How much of a name a message repeats."""


def homebox_sentence(status: int) -> str:
    """What a Homebox error status is, for the person."""
    if status == 404:
        return HOMEBOX_GONE
    if status == 403:
        return HOMEBOX_FORBIDDEN
    return HOMEBOX_FAILED if status >= 500 else HOMEBOX_REFUSED


def plain_reason(error: BaseException) -> str:
    """``error`` as a reason to show. Errors of this app's own making keep their words."""
    if isinstance(error, HomeboxCompanionError):
        return error.user_message
    if isinstance(error, httpx.TimeoutException):
        return HOMEBOX_SLOW
    if isinstance(error, httpx.TransportError):
        return HOMEBOX_UNREACHABLE
    return str(error) or type(error).__name__


def short_name(name: str, limit: int = NAME_IN_MESSAGE) -> str:
    """``name`` as a message repeats it: a long one cut off with "…"."""
    return name if len(name) <= limit else f"{name[: limit - 1].rstrip()}…"
