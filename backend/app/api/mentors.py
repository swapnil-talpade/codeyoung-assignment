from typing import Annotated

from fastapi import APIRouter, Query

from app.api.deps import MentorScheduleDep
from app.schemas import CalendarDate, ErrorOut, MentorScheduleOut, MentorsOut

router = APIRouter(tags=["mentors"])


@router.get("/mentors", response_model=MentorsOut, summary="The mentor roster")
def list_mentors(service: MentorScheduleDep) -> MentorsOut:
    return service.roster()


@router.get(
    "/mentors/{mentor_id}/bookings",
    response_model=MentorScheduleOut,
    summary="A mentor's classes by their own date, with each day's count against the cap",
    responses={
        404: {"model": ErrorOut, "description": "MENTOR_NOT_FOUND"},
        422: {"model": ErrorOut, "description": "VALIDATION_ERROR"},
    },
)
def mentor_schedule(
    mentor_id: int,
    service: MentorScheduleDep,
    from_: Annotated[
        CalendarDate | None,
        Query(alias="from", description="First date on the mentor's calendar; defaults to today"),
    ] = None,
    to: Annotated[
        CalendarDate | None,
        Query(
            description="Last date, inclusive; defaults to 14 days after from, which from today "
            "is the last date a class can be booked on; at most 31 days"
        ),
    ] = None,
) -> MentorScheduleOut:
    return service.schedule(mentor_id, from_, to)
