"""Listing slots for a parent, and finding the open slots nearest a requested one."""

from collections import defaultdict
from datetime import UTC, date, datetime, timedelta

from sqlalchemy.orm import Session

from app.config import Settings
from app.db import Database
from app.domain.assignment import Commitments, ConfirmedClass
from app.domain.clock import Clock
from app.domain.slots import (
    MentorHours,
    SlotState,
    SlotStatus,
    SlotView,
    WeeklyHours,
    bookable_dates,
    bookable_range,
    nearest_available,
    render_slot,
    slot_states,
)
from app.domain.timeutils import load_zone, local_date, local_day_bounds, resolve_date_range
from app.models import Mentor
from app.repositories import bookings as bookings_repo
from app.repositories import mentors as mentors_repo
from app.schemas import SlotDayOut, SlotOut, SlotsOut

ALTERNATIVES_LIMIT = 3


class AvailabilityService:
    def __init__(self, database: Database, clock: Clock, settings: Settings) -> None:
        self._db = database
        self._clock = clock
        self._settings = settings

    def list_slots(self, timezone: str, first: date | None, last: date | None) -> SlotsOut:
        """Slots on a range of the parent's local dates, grouped by those dates.

        Every date in the range is returned, with an empty list when nothing is offered.
        By default that is every date a class can be booked on, so that no slot the
        booking endpoint would accept is left off the list.
        """
        zone = load_zone(timezone)
        now = self._clock.now()
        day_count = bookable_dates(now, self._settings.horizon, zone)
        dates = resolve_date_range(
            first, last, today=local_date(now, zone), default_days=day_count, max_days=day_count
        )
        range_start, _ = local_day_bounds(dates[0], zone)
        _, range_end = local_day_bounds(dates[-1], zone)
        earliest, latest = bookable_range(now, self._settings.min_notice, self._settings.horizon)

        with self._db.read_session() as session:
            states = load_slot_states(
                session, max(range_start, earliest), min(range_end, latest), self._settings
            )

        slots_by_date: defaultdict[date, list[SlotOut]] = defaultdict(list)
        for state in states:
            slot = SlotOut.from_view(render_slot(state, zone))
            slots_by_date[local_date(state.start_utc, zone)].append(slot)
        days = [
            SlotDayOut(
                date=day,
                available_count=sum(s.status == SlotStatus.AVAILABLE for s in slots_by_date[day]),
                slots=slots_by_date[day],
            )
            for day in dates
        ]
        return SlotsOut(timezone=zone.key, from_=dates[0], to=dates[-1], days=days)

    def nearest_open_slots(self, requested: datetime, timezone: str) -> list[SlotView]:
        """Up to three open slots nearest in time to ``requested``, rendered in ``timezone``.

        Searches the whole bookable window, not just the requested day.
        """
        earliest, latest = bookable_range(
            self._clock.now(), self._settings.min_notice, self._settings.horizon
        )
        with self._db.read_session() as session:
            states = load_slot_states(session, earliest, latest, self._settings)
        zone = load_zone(timezone)
        return [
            render_slot(state, zone)
            for state in nearest_available(states, requested, ALTERNATIVES_LIMIT)
        ]


def mentor_hours(mentor: Mentor) -> MentorHours:
    return MentorHours(
        mentor_id=mentor.id,
        zone=load_zone(mentor.timezone),
        weekly=tuple(WeeklyHours(r.weekday, r.start_time, r.end_time) for r in mentor.rules),
    )


def load_commitments(session: Session, start: datetime, end: datetime) -> Commitments:
    """Confirmed classes on every mentor date that a slot starting in [start, end) can fall on."""
    # A zone's date is never more than one day from the UTC date: offsets stay within
    # fourteen hours either way.
    first = start.astimezone(UTC).date() - timedelta(days=1)
    last = end.astimezone(UTC).date() + timedelta(days=1)
    return Commitments(
        ConfirmedClass(
            mentor_id=b.mentor_id,
            start_utc=b.start_utc,
            capacity_date=b.mentor_local_date,
            seat=b.capacity_seq,
        )
        for b in bookings_repo.confirmed_on_capacity_dates(session, first, last)
    )


def load_slot_states(
    session: Session, start: datetime, end: datetime, settings: Settings
) -> list[SlotState]:
    """The state of every slot starting in [start, end) that some active mentor works."""
    mentors = [mentor_hours(m) for m in mentors_repo.list_active_with_hours(session)]
    return slot_states(
        mentors,
        load_commitments(session, start, end),
        start,
        end,
        settings.slot_length,
        settings.max_classes_per_day,
    )
