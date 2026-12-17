"""The database's own guarantees, tested by inserting rows directly and skipping the service.

These are the backstop behind the check made inside the write lock: if the application
ever decided wrongly, the insert would still be refused.
"""

from datetime import UTC, date, datetime
from typing import Any
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError, StatementError

from app.db import Database
from app.models import Booking, BookingStatus, Parent
from tests.support import NOW, new_key, utc

WEDNESDAY_17 = date(2027, 3, 17)


@pytest.fixture
def parent_id(seeded_database: Database) -> int:
    with seeded_database.write_session.begin() as session:
        parent = Parent(
            email="dana@example.com", name="Dana", timezone="America/New_York", created_at=NOW
        )
        session.add(parent)
        session.flush()
        return parent.id


def _booking(parent_id: int, **overrides: Any) -> Booking:
    public_id = "bk_" + new_key()[:16]
    fields: dict[str, Any] = {
        "public_id": public_id,
        "parent_id": parent_id,
        "mentor_id": 4,
        "child_name": "Leo",
        "child_grade": 5,
        "start_utc": utc(2027, 3, 16, 21),
        "end_utc": utc(2027, 3, 16, 22),
        "parent_timezone": "America/New_York",
        "mentor_timezone": "Asia/Kolkata",
        "mentor_local_date": WEDNESDAY_17,
        "capacity_seq": 1,
        "status": BookingStatus.CONFIRMED,
        "class_link": f"https://meet.codeyoung.example/trial/{public_id}",
        "idempotency_key": new_key(),
        "created_at": NOW,
    }
    fields.update(overrides)
    return Booking(**fields)


def _insert(database: Database, *bookings: Booking) -> None:
    with database.write_session.begin() as session:
        session.add_all(bookings)


def test_a_mentor_cannot_hold_two_classes_at_one_instant(
    seeded_database: Database, parent_id: int
) -> None:
    _insert(seeded_database, _booking(parent_id))
    with pytest.raises(IntegrityError, match="start_utc"):
        _insert(seeded_database, _booking(parent_id, capacity_seq=2))


def test_two_mentors_can_teach_at_one_instant(seeded_database: Database, parent_id: int) -> None:
    _insert(seeded_database, _booking(parent_id), _booking(parent_id, mentor_id=5))


def test_a_seat_can_be_taken_once_a_day(seeded_database: Database, parent_id: int) -> None:
    _insert(seeded_database, _booking(parent_id))
    with pytest.raises(IntegrityError, match="capacity_seq"):
        _insert(seeded_database, _booking(parent_id, start_utc=utc(2027, 3, 16, 22)))


@pytest.mark.parametrize("seat", [1, 2, 3])
def test_a_third_class_on_one_mentor_date_is_rejected(
    seeded_database: Database, parent_id: int, seat: int
) -> None:
    _insert(
        seeded_database,
        _booking(parent_id, start_utc=utc(2027, 3, 16, 19), capacity_seq=1),
        _booking(parent_id, start_utc=utc(2027, 3, 16, 20), capacity_seq=2),
    )
    with pytest.raises(IntegrityError):
        _insert(seeded_database, _booking(parent_id, capacity_seq=seat))


def test_seats_are_per_mentor_date(seeded_database: Database, parent_id: int) -> None:
    _insert(
        seeded_database,
        _booking(parent_id),
        _booking(parent_id, start_utc=utc(2027, 3, 17, 21), mentor_local_date=date(2027, 3, 18)),
    )


def test_an_idempotency_key_names_one_booking_for_ever(
    seeded_database: Database, parent_id: int
) -> None:
    key = new_key()
    _insert(
        seeded_database, _booking(parent_id, idempotency_key=key, status=BookingStatus.CANCELLED)
    )
    with pytest.raises(IntegrityError, match="idempotency_key"):
        _insert(seeded_database, _booking(parent_id, idempotency_key=key, mentor_id=6))


def test_public_ids_are_unique(seeded_database: Database, parent_id: int) -> None:
    _insert(seeded_database, _booking(parent_id, public_id="bk_SameIdTwice0000"))
    with pytest.raises(IntegrityError, match="public_id"):
        _insert(seeded_database, _booking(parent_id, public_id="bk_SameIdTwice0000", mentor_id=6))


def test_a_cancelled_booking_frees_its_slot_and_seat(
    seeded_database: Database, parent_id: int
) -> None:
    first = _booking(parent_id)
    _insert(seeded_database, first)
    with seeded_database.write_session.begin() as session:
        session.execute(
            update(Booking)
            .where(Booking.public_id == first.public_id)
            .values(status=BookingStatus.CANCELLED, cancelled_at=NOW)
        )
    _insert(seeded_database, _booking(parent_id))  # same mentor, instant and seat


def test_naive_datetimes_are_refused(seeded_database: Database, parent_id: int) -> None:
    naive = datetime(2027, 3, 16, 21)  # noqa: DTZ001  (the point of the test)
    with pytest.raises(StatementError, match="naive datetime"):
        _insert(seeded_database, _booking(parent_id, start_utc=naive))


def test_instants_are_stored_as_utc_and_read_back_aware(
    seeded_database: Database, parent_id: int
) -> None:
    in_new_york = datetime(2027, 3, 16, 17, tzinfo=ZoneInfo("America/New_York"))
    booking = _booking(parent_id, start_utc=in_new_york)
    _insert(seeded_database, booking)
    with seeded_database.read_session() as session:
        stored = session.scalar(
            select(Booking.start_utc).where(Booking.public_id == booking.public_id)
        )
    assert stored == utc(2027, 3, 16, 21)
    assert stored is not None and stored.tzinfo is UTC
