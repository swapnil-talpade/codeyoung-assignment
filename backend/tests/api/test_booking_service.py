"""BookingService behaviour that is easier to see without HTTP in the way."""

import logging
from collections.abc import Callable
from datetime import datetime

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import Settings
from app.db import Database
from app.domain.assignment import Commitments
from app.domain.errors import SlotUnavailable
from app.models import Parent
from app.repositories import bookings as bookings_repo
from app.schemas import BookingOut, BookingRequest
from app.services import availability as availability_module
from app.services import booking as booking_module
from app.services.availability import AvailabilityService
from app.services.booking import MAX_ATTEMPTS, BookingService
from tests.support import FixedClock, booking_body, new_key


def _service(
    settings: Settings,
    clock: FixedClock,
    database: Database,
    notify: Callable[[BookingOut], None],
) -> BookingService:
    availability = AvailabilityService(database, clock, settings)
    return BookingService(database, clock, settings, availability, notify=notify)


def test_a_failing_notification_never_undoes_the_booking(
    settings: Settings,
    clock: FixedClock,
    seeded_database: Database,
    caplog: pytest.LogCaptureFixture,
) -> None:
    def broken(_booking: BookingOut) -> None:
        raise ConnectionError("mail server down")

    service = _service(settings, clock, seeded_database, broken)
    request = BookingRequest.model_validate(booking_body("2027-03-16T21:00:00Z"))
    with caplog.at_level(logging.ERROR):
        booking, created = service.create(request, new_key())
    assert created
    assert service.get(booking.id) == booking
    assert "Could not send notifications" in caplog.text


def test_notifications_are_sent_once_and_not_on_replay(
    settings: Settings, clock: FixedClock, seeded_database: Database
) -> None:
    sent: list[BookingOut] = []
    service = _service(settings, clock, seeded_database, sent.append)
    request = BookingRequest.model_validate(booking_body("2027-03-16T21:00:00Z"))
    key = new_key()
    first, _ = service.create(request, key)
    replay, created = service.create(request, key)
    assert not created
    assert replay == first
    assert sent == [first]


SLOT = "2027-03-16T21:00:00Z"  # four night-shift mentors work then


def _blind_first_checks(monkeypatch: pytest.MonkeyPatch, blind_attempts: int) -> list[Commitments]:
    """Make the decision inside the lock see no existing classes for the first attempts.

    With no classes visible, mentor 4 (lowest id) looks free, so a blind attempt collides
    with any class she has at that instant. Returns the commitments used, one per attempt.
    """
    handed_out: list[Commitments] = []
    real_upcoming = bookings_repo.unfinished_count_by_mentor

    def load(session: Session, start: datetime, end: datetime) -> Commitments:
        blind = len(handed_out) < blind_attempts
        handed_out.append(
            Commitments([]) if blind else availability_module.load_commitments(session, start, end)
        )
        return handed_out[-1]

    def upcoming(session: Session, now: datetime) -> dict[int, int]:
        return {} if len(handed_out) <= blind_attempts else real_upcoming(session, now)

    monkeypatch.setattr(booking_module, "load_commitments", load)
    monkeypatch.setattr(bookings_repo, "unfinished_count_by_mentor", upcoming)
    return handed_out


def test_a_wrong_decision_is_caught_by_an_index_and_decided_again(
    settings: Settings,
    clock: FixedClock,
    seeded_database: Database,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    service = _service(settings, clock, seeded_database, lambda _booking: None)
    for i in range(3):
        earlier = booking_body(SLOT, email=f"p{i}@x.com")
        service.create(BookingRequest.model_validate(earlier), new_key())
    attempts = _blind_first_checks(monkeypatch, blind_attempts=1)

    request = BookingRequest.model_validate(booking_body(SLOT, email="late@x.com"))
    booking, created = service.create(request, new_key())

    # Attempt 1 gave the class to mentor 4, who already teaches then: the index refused
    # it. Attempt 2 saw the real bookings and chose the one mentor left.
    assert len(attempts) == 2
    assert created and booking.mentor.name == "Vikram Rao"


def test_repeated_collisions_end_in_slot_unavailable(
    settings: Settings,
    clock: FixedClock,
    seeded_database: Database,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    service = _service(settings, clock, seeded_database, lambda _booking: None)
    for i in range(4):
        earlier = booking_body(SLOT, email=f"p{i}@x.com")
        service.create(BookingRequest.model_validate(earlier), new_key())
    attempts = _blind_first_checks(monkeypatch, blind_attempts=99)

    request = BookingRequest.model_validate(booking_body(SLOT, email="late@x.com"))
    with pytest.raises(SlotUnavailable) as raised:
        service.create(request, new_key())

    assert len(attempts) == MAX_ATTEMPTS
    assert raised.value.alternatives  # found with a read session after the rollbacks
    with seeded_database.read_session() as session:
        assert session.scalar(select(func.count()).select_from(Parent)) == 4
