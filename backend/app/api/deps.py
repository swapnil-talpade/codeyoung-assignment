"""Hands each route the service it needs. The services are built once, in ``create_app``."""

from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, Request

from app.services.availability import AvailabilityService
from app.services.booking import BookingService
from app.services.mentor_schedule import MentorScheduleService


@dataclass(frozen=True)
class Services:
    availability: AvailabilityService
    bookings: BookingService
    mentor_schedule: MentorScheduleService


def _services(request: Request) -> Services:
    services: Services = request.app.state.services
    return services


def _availability(request: Request) -> AvailabilityService:
    return _services(request).availability


def _bookings(request: Request) -> BookingService:
    return _services(request).bookings


def _mentor_schedule(request: Request) -> MentorScheduleService:
    return _services(request).mentor_schedule


AvailabilityDep = Annotated[AvailabilityService, Depends(_availability)]
BookingsDep = Annotated[BookingService, Depends(_bookings)]
MentorScheduleDep = Annotated[MentorScheduleService, Depends(_mentor_schedule)]
