"""Maps every error to the one envelope all error responses share.

``{"error": {"code": ..., "message": ..., "details": {...}}}``. The message is written for
the parent and is safe to show; ``code`` is what the client branches on.
"""

import logging
from collections.abc import Sequence
from http import HTTPStatus
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.middleware.base import RequestResponseEndpoint
from starlette.responses import Response

from app.domain.errors import (
    AlreadyBooked,
    BookingNotFound,
    Busy,
    DomainError,
    IdempotencyKeyReused,
    InvalidInput,
    MentorNotFound,
    SlotNotBookable,
    SlotUnavailable,
)
from app.domain.timeutils import format_utc
from app.schemas import ErrorBody, ErrorOut, SlotOut

logger = logging.getLogger(__name__)

VALIDATION_MESSAGE = "Some details need checking. Please correct the highlighted fields."
INTERNAL_MESSAGE = "Something went wrong on our side. Please try again."

_DOMAIN_ERRORS: dict[type[DomainError], tuple[int, str, str]] = {
    InvalidInput: (422, "VALIDATION_ERROR", VALIDATION_MESSAGE),
    SlotNotBookable: (
        422,
        "SLOT_NOT_BOOKABLE",
        "That time can no longer be booked. Please choose another time.",
    ),
    SlotUnavailable: (
        409,
        "SLOT_UNAVAILABLE",
        "That time was just taken. Here are the closest times still open.",
    ),
    AlreadyBooked: (
        409,
        "ALREADY_BOOKED",
        "You already have a trial class coming up. Check your confirmation for the details.",
    ),
    IdempotencyKeyReused: (
        422,
        "IDEMPOTENCY_KEY_REUSED",
        "Something went wrong with this request. Please reload the page and try again.",
    ),
    BookingNotFound: (404, "BOOKING_NOT_FOUND", "We can't find that booking."),
    MentorNotFound: (404, "MENTOR_NOT_FOUND", "We can't find that mentor."),
    Busy: (503, "BUSY", "We're busy right now. Please try again."),
}


def register_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(DomainError, _domain_error)
    app.add_exception_handler(RequestValidationError, _validation_error)
    app.add_exception_handler(StarletteHTTPException, _http_error)
    app.middleware("http")(_unexpected_error)


def _error_response(
    status: int, code: str, message: str, details: dict[str, Any] | None = None
) -> JSONResponse:
    body = ErrorOut(error=ErrorBody(code=code, message=message, details=details or {}))
    return JSONResponse(status_code=status, content=body.model_dump(mode="json"))


async def _domain_error(_request: Request, exc: DomainError) -> JSONResponse:
    mapped = _DOMAIN_ERRORS.get(type(exc))
    if mapped is None:
        return _error_response(500, "INTERNAL_ERROR", INTERNAL_MESSAGE)
    status, code, message = mapped
    return _error_response(status, code, message, _details(exc))


def _details(exc: DomainError) -> dict[str, Any]:
    match exc:
        case SlotUnavailable():
            return {
                "requested_start_utc": format_utc(exc.requested_start_utc),
                "alternatives": [
                    SlotOut.from_view(view).model_dump(mode="json") for view in exc.alternatives
                ],
            }
        case SlotNotBookable():
            return {"reason": exc.reason.value}
        case InvalidInput():
            return {"fields": [{"field": exc.field, "message": exc.message}]}
        case _:
            # ALREADY_BOOKED deliberately says nothing about the existing booking:
            # anyone can type anyone's email.
            return {}


async def _validation_error(_request: Request, exc: RequestValidationError) -> JSONResponse:
    fields = [
        {"field": _field_name(error["loc"]), "message": error["msg"]} for error in exc.errors()
    ]
    return _error_response(422, "VALIDATION_ERROR", VALIDATION_MESSAGE, {"fields": fields})


def _field_name(loc: Sequence[str | int]) -> str:
    """``parent.email`` for ("body", "parent", "email"); the first part says where it came from."""
    path = loc[1:] if len(loc) > 1 else loc
    return ".".join(str(part) for part in path)


async def _http_error(_request: Request, exc: StarletteHTTPException) -> JSONResponse:
    status = HTTPStatus(exc.status_code)
    response = _error_response(status.value, status.name, status.phrase)
    if exc.headers:
        response.headers.update(exc.headers)
    return response


async def _unexpected_error(request: Request, call_next: RequestResponseEndpoint) -> Response:
    """Answers an error nothing else handled with the envelope, and logs it.

    A middleware, not a handler for ``Exception``: Starlette runs that handler outside
    every middleware, so its response would skip CORS and a page on another origin would
    see a failed request instead of this answer.
    """
    try:
        return await call_next(request)
    except Exception:
        logger.exception("Unhandled error on %s %s", request.method, request.url.path)
        return _error_response(500, "INTERNAL_ERROR", INTERNAL_MESSAGE)
