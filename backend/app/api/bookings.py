from typing import Annotated

from fastapi import APIRouter, Header, Response, status

from app.api.deps import BookingsDep
from app.schemas import BookingOut, BookingRequest, ErrorOut

router = APIRouter(tags=["bookings"])

IDEMPOTENCY_KEY_PATTERN = r"^[A-Za-z0-9_-]{8,128}$"


@router.post(
    "/bookings",
    response_model=BookingOut,
    status_code=status.HTTP_201_CREATED,
    summary="Book a slot; the server assigns the mentor",
    responses={
        200: {"model": BookingOut, "description": "Replay of an Idempotency-Key already used"},
        409: {"model": ErrorOut, "description": "SLOT_UNAVAILABLE or ALREADY_BOOKED"},
        422: {
            "model": ErrorOut,
            "description": "VALIDATION_ERROR, SLOT_NOT_BOOKABLE or IDEMPOTENCY_KEY_REUSED",
        },
        503: {"model": ErrorOut, "description": "BUSY: retry with the same Idempotency-Key"},
    },
)
def create_booking(
    body: BookingRequest,
    service: BookingsDep,
    response: Response,
    idempotency_key: Annotated[
        str,
        Header(
            alias="Idempotency-Key",
            pattern=IDEMPOTENCY_KEY_PATTERN,
            description="8 to 128 letters, digits, - or _ (a UUID fits). "
            "Reuse it when retrying the same booking.",
        ),
    ],
) -> BookingOut:
    booking, created = service.create(body, idempotency_key)
    if not created:
        response.status_code = status.HTTP_200_OK
    return booking


@router.get(
    "/bookings/{booking_id}",
    response_model=BookingOut,
    summary="Fetch a booking for its confirmation page",
    responses={404: {"model": ErrorOut, "description": "BOOKING_NOT_FOUND"}},
)
def get_booking(booking_id: str, service: BookingsDep) -> BookingOut:
    return service.get(booking_id)
