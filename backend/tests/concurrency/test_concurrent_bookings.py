"""Simultaneous bookings: real threads, a file database, and FastAPI's thread pool.

Requests go through the test client from many threads at once; FastAPI runs each plain
``def`` endpoint in its own worker thread, with its own database connection.
"""

import random
import threading
from collections import Counter
from collections.abc import Iterator, Sequence
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from datetime import time, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from fastapi.testclient import TestClient
from httpx import Response
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.config import Settings
from app.db import Database
from app.domain.assignment import capacity_date
from app.domain.slots import working_slot_starts
from app.domain.timeutils import format_utc
from app.main import create_app
from app.models import Booking, BookingStatus, Mentor
from app.services.availability import mentor_hours
from tests.support import (
    FixedClock,
    add_mentor,
    booking_body,
    every_day,
    new_key,
    post_booking,
    utc,
)

KOLKATA = ZoneInfo("Asia/Kolkata")
HOUR = timedelta(hours=1)
SLOT = "2027-03-16T21:00:00Z"  # 2:30 AM Wednesday 17 March in India: four night mentors


def _all_at_once(
    client: TestClient, requests: Sequence[tuple[dict[str, Any], str]]
) -> list[Response]:
    """Send every request from its own thread, released together."""
    barrier = threading.Barrier(len(requests))

    def send(item: tuple[dict[str, Any], str]) -> Response:
        body, key = item
        barrier.wait()
        return post_booking(client, body, key)

    with ThreadPoolExecutor(max_workers=len(requests)) as pool:
        return list(pool.map(send, requests))


def _confirmed(database: Database) -> list[Booking]:
    with database.read_session() as session:
        query = select(Booking).where(Booking.status == BookingStatus.CONFIRMED)
        return list(session.scalars(query))


def _error_code(response: Response) -> str:
    return response.json()["error"]["code"]


def test_twenty_parents_race_for_the_last_seat(
    client: TestClient, seeded_database: Database
) -> None:
    for i in range(3):
        assert post_booking(client, booking_body(SLOT, email=f"early{i}@x.com")).status_code == 201

    responses = _all_at_once(
        client, [(booking_body(SLOT, email=f"racer{i}@x.com"), new_key()) for i in range(20)]
    )

    assert sorted(r.status_code for r in responses) == [201] + [409] * 19
    assert {_error_code(r) for r in responses if r.status_code == 409} == {"SLOT_UNAVAILABLE"}
    at_slot = [b for b in _confirmed(seeded_database) if format_utc(b.start_utc) == SLOT]
    assert len(at_slot) == 4
    assert len({b.mentor_id for b in at_slot}) == 4


@contextmanager
def _case_c(
    settings: Settings, clock: FixedClock, database: Database, *, second_mentor: bool
) -> Iterator[TestClient]:
    """Mentor 1 works 00:30 to 05:30 India time and already has one class on Wednesday
    17 March; mentor 2, when present, works 02:30 to 05:30. Parent A then wants 20:00 UTC
    (only mentor 1 works) and parent B 22:00 UTC (both work)."""
    add_mentor(database, 1, every_day(time(0, 30), time(5, 30)))
    if second_mentor:
        add_mentor(database, 2, every_day(time(2, 30), time(5, 30)))
    with TestClient(create_app(settings, clock, database)) as client:
        first = post_booking(client, booking_body("2027-03-16T19:00:00Z", email="first@x.com"))
        assert first.status_code == 201
        yield client


CASE_C_REQUESTS = [
    (booking_body("2027-03-16T20:00:00Z", email="a@x.com"), new_key()),
    (booking_body("2027-03-16T22:00:00Z", email="b@x.com"), new_key()),
]


def test_case_c_same_mentors_last_seat_with_no_one_else(
    settings: Settings, clock: FixedClock, database: Database
) -> None:
    with _case_c(settings, clock, database, second_mentor=False) as client:
        a, b = _all_at_once(client, CASE_C_REQUESTS)

    assert sorted([a.status_code, b.status_code]) == [201, 409]
    loser = a if a.status_code == 409 else b
    assert _error_code(loser) == "SLOT_UNAVAILABLE"
    assert Counter(bk.mentor_id for bk in _confirmed(database)) == {1: 2}


def test_case_c_second_parent_gets_another_mentor(
    settings: Settings, clock: FixedClock, database: Database
) -> None:
    with _case_c(settings, clock, database, second_mentor=True) as client:
        a, b = _all_at_once(client, CASE_C_REQUESTS)

    # Whichever runs first, both succeed: at 20:00 only mentor 1 works, and 22:00 goes to
    # mentor 2 either because mentor 1 is capped or because mentor 2 is less loaded.
    assert (a.status_code, b.status_code) == (201, 201)
    assert Counter(bk.mentor_id for bk in _confirmed(database)) == {1: 2, 2: 1}


def test_random_storm_never_breaks_an_invariant(
    client: TestClient, seeded_database: Database
) -> None:
    rng = random.Random(20271107)
    # Every hour from 13:00 UTC on 16 March for 2.5 days: all three shifts on four India
    # dates, plus hours nobody works. 150 requests for about 60 seats forces the cap.
    hours = [utc(2027, 3, 16, 13) + HOUR * n for n in range(60)]
    emails = [f"storm{n}@x.com" for n in range(120)]  # some parents try twice
    requests = [
        (booking_body(format_utc(rng.choice(hours)), email=rng.choice(emails)), new_key())
        for _ in range(150)
    ]

    with ThreadPoolExecutor(max_workers=16) as pool:
        responses = list(pool.map(lambda item: post_booking(client, *item), requests))

    outcomes = Counter("CREATED" if r.status_code == 201 else _error_code(r) for r in responses)
    assert set(outcomes) <= {"CREATED", "SLOT_UNAVAILABLE", "ALREADY_BOOKED"}, outcomes
    assert outcomes["SLOT_UNAVAILABLE"] > 0 and outcomes["ALREADY_BOOKED"] > 0

    with seeded_database.read_session() as session:
        mentors = {
            m.id: mentor_hours(m)
            for m in session.scalars(select(Mentor).options(selectinload(Mentor.rules)))
        }
    confirmed = _confirmed(seeded_database)
    assert len(confirmed) == outcomes["CREATED"]

    per_day = Counter((b.mentor_id, b.mentor_local_date) for b in confirmed)
    per_instant = Counter((b.mentor_id, b.start_utc) for b in confirmed)
    per_parent = Counter(b.parent_id for b in confirmed)
    assert max(per_day.values()) == 2  # the cap was reached, and never passed
    assert max(per_instant.values()) == 1
    assert max(per_parent.values()) == 1
    for booking in confirmed:
        assert booking.mentor_local_date == capacity_date(booking.start_utc, KOLKATA)
        works = working_slot_starts(
            mentors[booking.mentor_id], booking.start_utc, booking.end_utc, HOUR
        )
        assert works == {booking.start_utc}, "assigned to a mentor who was not working"


def test_concurrent_retries_with_one_key_create_one_booking(
    client: TestClient, seeded_database: Database
) -> None:
    key = new_key()
    responses = _all_at_once(client, [(booking_body(SLOT), key)] * 8)

    assert sorted(r.status_code for r in responses) == [200] * 7 + [201]
    assert len({r.json()["id"] for r in responses}) == 1
    assert len(_confirmed(seeded_database)) == 1
