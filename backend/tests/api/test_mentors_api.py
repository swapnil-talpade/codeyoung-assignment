"""GET /api/mentors and GET /api/mentors/{mentor_id}/bookings."""

from collections.abc import Iterator
from datetime import time
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, update

from app.config import Settings
from app.db import Database
from app.main import create_app
from app.models import Booking, BookingStatus
from tests.support import (
    LOCAL_TIMES_KEYS,
    FixedClock,
    add_mentor,
    booking_body,
    every_day,
    post_booking,
    utc,
)


@pytest.fixture
def solo_client(settings: Settings, clock: FixedClock, database: Database) -> Iterator[TestClient]:
    """Ananya Iyer as the only mentor, on the night shift every day, so every class is hers."""
    add_mentor(database, 4, every_day(time(0, 30), time(5, 30)), name="Ananya Iyer")
    with TestClient(create_app(settings, clock, database)) as client:
        yield client


def _schedule(client: TestClient, mentor_id: int = 4, **params: str) -> dict[str, Any]:
    response = client.get(f"/api/mentors/{mentor_id}/bookings", params=params)
    assert response.status_code == 200, response.text
    return response.json()


def _book_dashboard_example(client: TestClient) -> list[dict[str, Any]]:
    """The three classes from the design's dashboard sketch."""
    bodies = [
        booking_body(
            "2027-03-16T19:00:00Z",
            email="imogen@example.com",
            timezone="Europe/London",
            parent_name="Imogen Clarke",
            child_name="Freya",
            grade=4,
        ),
        booking_body("2027-03-16T21:00:00Z"),
        booking_body(
            "2027-03-17T20:00:00Z",
            email="marcus@example.com",
            parent_name="Marcus Bell",
            child_name="Nora",
            grade=3,
        ),
    ]
    responses = [post_booking(client, body) for body in bodies]
    assert [r.status_code for r in responses] == [201, 201, 201]
    return [r.json() for r in responses]


def test_roster(client: TestClient) -> None:
    response = client.get("/api/mentors")
    assert response.status_code == 200
    mentors = response.json()["mentors"]
    assert [m["id"] for m in mentors] == list(range(1, 11))
    assert {"id": 4, "name": "Ananya Iyer", "timezone": "Asia/Kolkata"} in mentors
    assert all(set(m) == {"id", "name", "timezone"} for m in mentors)


def test_schedule_groups_by_india_date_with_counts(solo_client: TestClient) -> None:
    booked = _book_dashboard_example(solo_client)
    body = _schedule(solo_client, **{"from": "2027-03-17", "to": "2027-03-30"})

    assert body["mentor"] == {"id": 4, "name": "Ananya Iyer", "timezone": "Asia/Kolkata"}
    assert (body["from"], body["to"], body["max_classes_per_day"]) == (
        "2027-03-17",
        "2027-03-30",
        2,
    )
    assert len(body["days"]) == 14  # every date, empty ones included
    wednesday, thursday, friday = body["days"][:3]

    # Both of Wednesday's classes fall on Tuesday 16 March for the parents.
    assert (wednesday["date"], wednesday["booked_count"], wednesday["is_full"]) == (
        "2027-03-17",
        2,
        True,
    )
    assert [b["class_link"] for b in wednesday["bookings"]] == [
        booked[0]["class_link"],
        booked[1]["class_link"],
    ]
    assert (thursday["date"], thursday["booked_count"], thursday["is_full"]) == (
        "2027-03-18",
        1,
        False,
    )
    assert (friday["booked_count"], friday["is_full"], friday["bookings"]) == (0, False, [])

    first = wednesday["bookings"][0]
    assert first == {
        "status": "CONFIRMED",
        "start_utc": "2027-03-16T19:00:00Z",
        "end_utc": "2027-03-16T20:00:00Z",
        "mentor_time": {
            "timezone": "Asia/Kolkata",
            "start_local": "2027-03-17T00:30:00+05:30",
            "end_local": "2027-03-17T01:30:00+05:30",
            "tz_abbr": "IST",
            "end_tz_abbr": "IST",
            "utc_offset": "+05:30",
        },
        "parent_time": {
            "timezone": "Europe/London",
            "start_local": "2027-03-16T19:00:00+00:00",
            "end_local": "2027-03-16T20:00:00+00:00",
            "tz_abbr": "GMT",
            "end_tz_abbr": "GMT",
            "utc_offset": "+00:00",
        },
        "parent": {"name": "Imogen Clarke"},
        "child": {"name": "Freya", "grade": 4},
        "class_link": booked[0]["class_link"],
    }
    assert set(wednesday["bookings"][1]["parent_time"]) == LOCAL_TIMES_KEYS


def test_schedule_never_shows_a_parents_email(solo_client: TestClient) -> None:
    booked = _book_dashboard_example(solo_client)
    response = solo_client.get("/api/mentors/4/bookings", params={"from": "2027-03-17"})
    assert "@" not in response.text
    # Nor the booking ids, each of which opens a confirmation page that shows the email.
    for booking in booked:
        assert booking["id"].removeprefix("bk_") not in response.text


def test_third_class_on_an_india_date_is_refused(solo_client: TestClient) -> None:
    _book_dashboard_example(solo_client)
    # 22:00 UTC on 16 March is 3:30 AM on Wednesday 17 March in India: her third that day.
    response = post_booking(solo_client, booking_body("2027-03-16T22:00:00Z", email="c@x.com"))
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "SLOT_UNAVAILABLE"
    # 19:00 UTC on 17 March is 12:30 AM Thursday in India, where she has one class so far.
    thursday = post_booking(solo_client, booking_body("2027-03-17T19:00:00Z", email="d@x.com"))
    assert thursday.status_code == 201


def test_completed_classes_stay_listed_and_counted(
    solo_client: TestClient, clock: FixedClock
) -> None:
    booked = _book_dashboard_example(solo_client)
    clock.set(utc(2027, 3, 16, 20, 30))  # the first class has ended, the second has not
    wednesday = _schedule(solo_client, **{"from": "2027-03-17", "to": "2027-03-17"})["days"][0]
    assert [b["status"] for b in wednesday["bookings"]] == ["COMPLETED", "CONFIRMED"]
    assert (wednesday["booked_count"], wednesday["is_full"]) == (2, True)
    assert solo_client.get(f"/api/bookings/{booked[0]['id']}").json()["status"] == "COMPLETED"


def test_cancelled_classes_are_left_out_and_free_their_seat(
    solo_client: TestClient, database: Database
) -> None:
    booked = _book_dashboard_example(solo_client)
    with database.write_session.begin() as session:
        session.execute(
            update(Booking)
            .where(Booking.public_id == booked[0]["id"])
            .values(status=BookingStatus.CANCELLED, cancelled_at=utc(2027, 3, 11))
        )
    wednesday = _schedule(solo_client, **{"from": "2027-03-17", "to": "2027-03-17"})["days"][0]
    assert [b["class_link"] for b in wednesday["bookings"]] == [booked[1]["class_link"]]
    assert (wednesday["booked_count"], wednesday["is_full"]) == (1, False)

    # The same slot can be booked again, and takes the freed seat.
    again = post_booking(solo_client, booking_body("2027-03-16T19:00:00Z", email="new@x.com"))
    assert again.status_code == 201
    with database.read_session() as session:
        seat = session.scalar(
            select(Booking.capacity_seq).where(Booking.public_id == again.json()["id"])
        )
    assert seat == 1


def test_schedule_defaults_to_every_date_a_class_can_be_booked_on(
    solo_client: TestClient, clock: FixedClock
) -> None:
    clock.set(utc(2027, 3, 16, 21))  # Tuesday in New York, already Wednesday in India
    body = _schedule(solo_client)
    # Fourteen days of 24 hours from now is 2:30 AM on 31 March in India.
    assert (body["from"], body["to"]) == ("2027-03-17", "2027-03-31")


def test_the_last_class_that_can_be_booked_is_on_the_default_schedule(
    solo_client: TestClient, clock: FixedClock
) -> None:
    clock.set(utc(2027, 3, 15, 19, 30))
    # The last slot inside the horizon: 12:30 AM on 30 March in India, her fifteenth date.
    booked = post_booking(solo_client, booking_body("2027-03-29T19:00:00Z"))
    assert booked.status_code == 201, booked.text
    last_day = _schedule(solo_client)["days"][-1]
    assert (last_day["date"], last_day["booked_count"]) == ("2027-03-30", 1)


# The last two are ids no database row can have: SQLite stores nothing above 2**63 - 1.
@pytest.mark.parametrize("mentor_id", [999, 0, -4, 2**63, 10**30])
def test_unknown_mentor(client: TestClient, mentor_id: int) -> None:
    response = client.get(f"/api/mentors/{mentor_id}/bookings")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "MENTOR_NOT_FOUND"


@pytest.mark.parametrize(
    "params",
    [
        {"from": "2027-03-01", "to": "2027-04-01"},  # 32 days
        {"from": "2027-03-10", "to": "2027-03-09"},
        {"from": "tomorrow"},
        # Dates so near the edge of the calendar that adding a day would overflow.
        {"from": "9999-12-25"},
        {"from": "0001-01-01"},
        {"from": "2027-03-10", "to": "9999-12-31"},
    ],
)
def test_invalid_schedule_range(client: TestClient, params: dict[str, str]) -> None:
    response = client.get("/api/mentors/4/bookings", params=params)
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_a_31_day_schedule_is_allowed(client: TestClient) -> None:
    body = _schedule(client, **{"from": "2027-03-01", "to": "2027-03-31"})
    assert len(body["days"]) == 31


def test_schedule_ignores_other_mentors(client: TestClient) -> None:
    post_booking(client, booking_body("2027-03-16T21:00:00Z"))  # goes to Ananya (id 4)
    assert _schedule(client, mentor_id=5, **{"from": "2027-03-17"})["days"][0]["bookings"] == []
    assert _schedule(client, mentor_id=4, **{"from": "2027-03-17"})["days"][0]["booked_count"] == 1


def test_classes_are_listed_in_time_order(solo_client: TestClient) -> None:
    for i, hour in enumerate([21, 19]):
        post_booking(solo_client, booking_body(f"2027-03-16T{hour}:00:00Z", email=f"o{i}@x.com"))
    wednesday = _schedule(solo_client, **{"from": "2027-03-17", "to": "2027-03-17"})["days"][0]
    starts = [b["start_utc"] for b in wednesday["bookings"]]
    assert starts == ["2027-03-16T19:00:00Z", "2027-03-16T21:00:00Z"]
