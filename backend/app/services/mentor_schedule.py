"""The mentor roster, and a mentor's classes grouped by the dates the daily cap counts on."""

from collections import defaultdict
from datetime import date, datetime

from app.config import Settings
from app.db import Database
from app.domain.clock import Clock
from app.domain.errors import MentorNotFound
from app.domain.slots import bookable_dates
from app.domain.timeutils import load_zone, local_date, resolve_date_range
from app.models import Booking
from app.repositories import bookings as bookings_repo
from app.repositories import mentors as mentors_repo
from app.schemas import (
    ChildOut,
    LocalTimesOut,
    MentorClassOut,
    MentorDayOut,
    MentorOut,
    MentorScheduleOut,
    MentorsOut,
    ParentNameOut,
)

MAX_SCHEDULE_DAYS = 31


class MentorScheduleService:
    def __init__(self, database: Database, clock: Clock, settings: Settings) -> None:
        self._db = database
        self._clock = clock
        self._settings = settings

    def roster(self) -> MentorsOut:
        with self._db.read_session() as session:
            mentors = mentors_repo.list_active(session)
            return MentorsOut(
                mentors=[MentorOut(id=m.id, name=m.name, timezone=m.timezone) for m in mentors]
            )

    def schedule(self, mentor_id: int, first: date | None, last: date | None) -> MentorScheduleOut:
        """A mentor's confirmed and completed classes on a range of their own dates.

        Every date in the range is returned, and ``booked_count`` is the number the cap is
        compared with. Nothing that identifies the booking to its parent is included:
        not their email, and not the booking id that opens their confirmation page.
        """
        now = self._clock.now()
        with self._db.read_session() as session:
            mentor = mentors_repo.get(session, mentor_id)
            if mentor is None:
                raise MentorNotFound()
            zone = load_zone(mentor.timezone)
            dates = resolve_date_range(
                first,
                last,
                today=local_date(now, zone),
                # Every date a class can be booked on, so one booked for the last of them
                # is on the page from the start.
                default_days=bookable_dates(now, self._settings.horizon, zone),
                max_days=MAX_SCHEDULE_DAYS,
            )
            bookings = bookings_repo.confirmed_for_mentor_on_capacity_dates(
                session, mentor.id, dates[0], dates[-1]
            )

            # Grouped by the date stored on each booking, which is the date the unique
            # index counts seats on. The dashboard and the cap therefore cannot disagree.
            classes_by_date: defaultdict[date, list[MentorClassOut]] = defaultdict(list)
            for booking in bookings:
                classes_by_date[booking.mentor_local_date].append(_class_out(booking, now))
            cap = self._settings.max_classes_per_day
            return MentorScheduleOut(
                mentor=MentorOut(id=mentor.id, name=mentor.name, timezone=mentor.timezone),
                from_=dates[0],
                to=dates[-1],
                max_classes_per_day=cap,
                days=[
                    MentorDayOut(
                        date=day,
                        booked_count=len(classes_by_date[day]),
                        is_full=len(classes_by_date[day]) >= cap,
                        bookings=classes_by_date[day],
                    )
                    for day in dates
                ],
            )


def _class_out(booking: Booking, now: datetime) -> MentorClassOut:
    return MentorClassOut(
        status=booking.status_at(now),
        start_utc=booking.start_utc,
        end_utc=booking.end_utc,
        mentor_time=LocalTimesOut.render(
            booking.start_utc, booking.end_utc, booking.mentor_timezone
        ),
        parent_time=LocalTimesOut.render(
            booking.start_utc, booking.end_utc, booking.parent_timezone
        ),
        parent=ParentNameOut(name=booking.parent_name),
        child=ChildOut(name=booking.child_name, grade=booking.child_grade),
        class_link=booking.class_link,
    )
