"""Helpers shared by the test modules."""

import uuid
from collections.abc import Iterable
from datetime import UTC, datetime, time, timedelta
from typing import Any

from fastapi.testclient import TestClient
from httpx import Response

from app.db import Database
from app.models import AvailabilityRule, Mentor

# Wednesday 10 March 2027, noon UTC: New York is still on EST, the US changes on the 14th
# and the UK on the 28th, so the bookable window crosses one clock change.
NOW = datetime(2027, 3, 10, 12, tzinfo=UTC)

UTC_FORMAT = r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$"
LOCAL_FORMAT = r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$"
OFFSET_FORMAT = r"^[+-]\d{2}:\d{2}$"
SLOT_KEYS = {
    "start_utc",
    "end_utc",
    "start_local",
    "end_local",
    "tz_abbr",
    "end_tz_abbr",
    "utc_offset",
    "status",
}
LOCAL_TIMES_KEYS = {"timezone", "start_local", "end_local", "tz_abbr", "end_tz_abbr", "utc_offset"}


class FixedClock:
    """A clock that stays where it is put."""

    def __init__(self, now: datetime) -> None:
        self._now = now

    def now(self) -> datetime:
        return self._now

    def set(self, now: datetime) -> None:
        self._now = now

    def advance(self, delta: timedelta) -> None:
        self._now += delta


def utc(year: int, month: int, day: int, hour: int = 0, minute: int = 0) -> datetime:
    return datetime(year, month, day, hour, minute, tzinfo=UTC)


def new_key() -> str:
    return uuid.uuid4().hex


def booking_body(
    start_utc: str,
    *,
    email: str = "dana@example.com",
    timezone: str = "America/New_York",
    parent_name: str = "Dana Whitfield",
    child_name: str = "Leo",
    grade: int | None = 5,
) -> dict[str, Any]:
    return {
        "start_utc": start_utc,
        "parent": {"name": parent_name, "email": email, "timezone": timezone},
        "child": {"name": child_name, "grade": grade},
    }


def post_booking(client: TestClient, body: dict[str, Any], key: str | None = None) -> Response:
    return client.post("/api/bookings", json=body, headers={"Idempotency-Key": key or new_key()})


def add_mentor(
    database: Database,
    mentor_id: int,
    weekly: Iterable[tuple[int, time, time]],
    *,
    zone: str = "Asia/Kolkata",
    name: str | None = None,
) -> None:
    """Insert a mentor with weekly hours given as (weekday, start, end) on their own clock."""
    name = name or f"Mentor {mentor_id}"
    with database.write_session.begin() as session:
        session.add(
            Mentor(
                id=mentor_id,
                name=name,
                email=f"mentor{mentor_id}@codeyoung.example",
                timezone=zone,
                bio=f"Bio of {name}.",
                active=True,
                rules=[
                    AvailabilityRule(weekday=weekday, start_time=start, end_time=end)
                    for weekday, start, end in weekly
                ],
            )
        )


def every_day(start: time, end: time) -> list[tuple[int, time, time]]:
    return [(weekday, start, end) for weekday in range(7)]
