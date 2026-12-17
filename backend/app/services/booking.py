"""Creating a booking, and fetching one for its confirmation page."""

import logging
import secrets
import string
from collections.abc import Callable
from datetime import datetime

from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.orm import Session

from app.config import Settings
from app.db import Database, is_lock_timeout
from app.domain.assignment import assign
from app.domain.clock import Clock
from app.domain.errors import (
    AlreadyBooked,
    BookingNotFound,
    Busy,
    IdempotencyKeyReused,
    SlotUnavailable,
)
from app.domain.slots import check_bookable, slot_states
from app.domain.timeutils import load_zone, render_local
from app.models import Booking, BookingStatus, Parent
from app.repositories import bookings as bookings_repo
from app.repositories import mentors as mentors_repo
from app.repositories import parents as parents_repo
from app.schemas import (
    BookingOut,
    BookingRequest,
    ChildOut,
    LocalTimesOut,
    MentorPublicOut,
    ParentOut,
)
from app.services.availability import AvailabilityService, load_commitments, mentor_hours
from app.services.notifications import send_booking_notifications

logger = logging.getLogger(__name__)

MAX_ATTEMPTS = 3
_PUBLIC_ID_ALPHABET = string.ascii_letters + string.digits


class BookingService:
    def __init__(
        self,
        database: Database,
        clock: Clock,
        settings: Settings,
        availability: AvailabilityService,
        notify: Callable[[BookingOut], None] = send_booking_notifications,
    ) -> None:
        self._db = database
        self._clock = clock
        self._settings = settings
        self._availability = availability
        self._notify = notify

    def create(self, request: BookingRequest, idempotency_key: str) -> tuple[BookingOut, bool]:
        """Book the requested slot with a mentor the system chooses.

        Returns the booking and whether this call created it; False means the key was
        already used for this slot and email, and the original booking is returned.
        """
        for attempt in range(1, MAX_ATTEMPTS + 1):
            try:
                # BEGIN IMMEDIATE: no other booking can be written until this one commits.
                with self._db.write_session.begin() as session:
                    outcome = self._decide(session, request, idempotency_key)
            except IntegrityError:
                # A unique index rejected the insert, so the check made under the lock
                # missed something. The transaction is rolled back; decide again.
                logger.warning("Booking insert rejected by a constraint (attempt %d)", attempt)
                continue
            except OperationalError as exc:
                if is_lock_timeout(exc):
                    raise Busy() from exc
                raise
            if outcome is None:
                break
            booking, created = outcome
            if created:
                self._send_notifications(booking)
            return booking, created

        # Outside the write transaction, so finding alternatives does not hold the lock.
        alternatives = self._availability.nearest_open_slots(
            request.start_utc, request.parent.timezone
        )
        raise SlotUnavailable(request.start_utc, alternatives)

    def get(self, public_id: str) -> BookingOut:
        with self._db.read_session() as session:
            booking = bookings_repo.get_by_public_id(session, public_id)
            if booking is None:
                raise BookingNotFound()
            return booking_out(booking, self._clock.now())

    def _decide(
        self, session: Session, request: BookingRequest, idempotency_key: str
    ) -> tuple[BookingOut, bool] | None:
        """Everything from the idempotency lookup to the insert, inside one write transaction.

        Returns None when no mentor can take the slot.
        """
        # A replay is answered before any other rule, so a retry whose original request
        # succeeded always gets that booking back, even if the slot has since closed.
        existing = bookings_repo.get_by_idempotency_key(session, idempotency_key)
        # The query above took the write lock, perhaps after waiting for another booking.
        # The clock is read only now, so every rule below judges the moment of the decision.
        now = self._clock.now()
        settings = self._settings
        if existing is not None:
            if (
                existing.start_utc != request.start_utc
                or existing.parent.email != request.parent.email
            ):
                raise IdempotencyKeyReused()
            return booking_out(existing, now), False

        check_bookable(
            request.start_utc, now, settings.slot_length, settings.min_notice, settings.horizon
        )

        parent = parents_repo.get_by_email(session, request.parent.email)
        if parent is not None and bookings_repo.parent_has_unfinished(session, parent.id, now):
            raise AlreadyBooked()

        start = request.start_utc
        end = start + settings.slot_length
        mentors = {m.id: m for m in mentors_repo.list_active_with_hours(session)}
        commitments = load_commitments(session, start, end)
        states = slot_states(
            [mentor_hours(m) for m in mentors.values()],
            commitments,
            start,
            end,
            settings.slot_length,
            settings.max_classes_per_day,
        )
        if not states or not states[0].eligible_mentor_ids:
            return None
        assignment = assign(
            start,
            {mid: load_zone(mentors[mid].timezone) for mid in states[0].eligible_mentor_ids},
            commitments,
            bookings_repo.unfinished_count_by_mentor(session, now),
            settings.max_classes_per_day,
        )
        mentor = mentors[assignment.mentor_id]

        if parent is None:
            parent = Parent(email=request.parent.email, created_at=now)
            parents_repo.add(session, parent)
        parent.name = request.parent.name
        parent.timezone = request.parent.timezone

        public_id = "bk_" + "".join(secrets.choice(_PUBLIC_ID_ALPHABET) for _ in range(16))
        booking = Booking(
            public_id=public_id,
            parent=parent,
            mentor=mentor,
            child_name=request.child.name,
            child_grade=request.child.grade,
            start_utc=start,
            end_utc=end,
            parent_timezone=request.parent.timezone,
            mentor_timezone=mentor.timezone,
            mentor_local_date=assignment.capacity_date,
            capacity_seq=assignment.seat,
            status=BookingStatus.CONFIRMED,
            class_link=f"{settings.class_link_base}/{public_id}",
            idempotency_key=idempotency_key,
            created_at=now,
        )
        bookings_repo.add(session, booking)
        session.flush()  # any unique-index violation surfaces here, inside the retry loop
        return booking_out(booking, now), True

    def _send_notifications(self, booking: BookingOut) -> None:
        """Runs after commit. A failure is logged and never undoes the booking."""
        try:
            self._notify(booking)
        except Exception:
            logger.exception("Could not send notifications for booking %s", booking.id)


def booking_out(booking: Booking, now: datetime) -> BookingOut:
    """The booking as the parent sees it. Call while the session is open."""
    return BookingOut(
        id=booking.public_id,
        status=booking.status_at(now),
        start_utc=booking.start_utc,
        end_utc=booking.end_utc,
        class_link=booking.class_link,
        parent=ParentOut(name=booking.parent.name, email=booking.parent.email),
        child=ChildOut(name=booking.child_name, grade=booking.child_grade),
        mentor=MentorPublicOut(name=booking.mentor.name, bio=booking.mentor.bio),
        parent_time=LocalTimesOut.model_validate(
            render_local(booking.start_utc, booking.end_utc, load_zone(booking.parent_timezone))
        ),
        mentor_time=LocalTimesOut.model_validate(
            render_local(booking.start_utc, booking.end_utc, load_zone(booking.mentor_timezone))
        ),
        created_at_utc=booking.created_at,
    )
