from typing import Annotated

from fastapi import APIRouter, Query

from app.api.deps import AvailabilityDep
from app.schemas import CalendarDate, ErrorOut, SlotsOut, TimeZoneName

router = APIRouter(tags=["slots"])


@router.get(
    "/slots",
    response_model=SlotsOut,
    summary="Slots for a range of the parent's local dates",
    responses={422: {"model": ErrorOut, "description": "VALIDATION_ERROR"}},
)
def list_slots(
    service: AvailabilityDep,
    tz: Annotated[TimeZoneName, Query(description="The parent's IANA time zone")],
    from_: Annotated[
        CalendarDate | None,
        Query(alias="from", description="First local date; defaults to today in tz"),
    ] = None,
    to: Annotated[
        CalendarDate | None,
        Query(
            description="Last local date, inclusive; defaults to 14 days after from, which from "
            "today is the last date a class can be booked on"
        ),
    ] = None,
) -> SlotsOut:
    """Days are the parent's local dates. A slot is ``available`` when at least one mentor
    can take it and ``full`` when mentors work then but none can; times no mentor works
    are not listed."""
    return service.list_slots(tz, from_, to)
