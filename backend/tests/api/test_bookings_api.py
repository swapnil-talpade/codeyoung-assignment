"""POST /api/bookings and GET /api/bookings/{id}."""

import logging
import re
import sqlite3
from collections.abc import Callable
from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.config import Settings
from app.db import Database
from app.main import create_app
from app.models import Booking, BookingStatus, Parent
from tests.support import (
    LOCAL_FORMAT,
    LOCAL_TIMES_KEYS,
    OFFSET_FORMAT,
    SLOT_KEYS,
    UTC_FORMAT,
    FixedClock,
    booking_body,
    new_key,
    post_booking,
)

DOC_EXAMPLE_START = "2027-03-16T21:00:00Z"


def _confirmed_count(database: Database) -> int:
    with database.read_session() as session:
        rows = session.scalars(select(Booking).where(Booking.status == BookingStatus.CONFIRMED))
        return len(list(rows))


def test_happy_path_matches_the_contract(client: TestClient) -> None:
    response = post_booking(client, booking_body(DOC_EXAMPLE_START))
    assert response.status_code == 201, response.text
    body = response.json()

    assert re.fullmatch(r"bk_[A-Za-z0-9]{16}", body["id"])
    assert body["class_link"] == f"https://meet.codeyoung.example/trial/{body['id']}"
    assert body == {
        "id": body["id"],
        "status": "CONFIRMED",
        "start_utc": "2027-03-16T21:00:00Z",
        "end_utc": "2027-03-16T22:00:00Z",
        "class_link": body["class_link"],
        "parent": {"name": "Dana Whitfield", "email": "dana@example.com"},
        "child": {"name": "Leo", "grade": 5},
        "mentor": {"name": "Ananya Iyer", "bio": "Teaches Scratch and Python to ages 8 to 14."},
        "parent_time": {
            "timezone": "America/New_York",
            "start_local": "2027-03-16T17:00:00-04:00",
            "end_local": "2027-03-16T18:00:00-04:00",
            "tz_abbr": "EDT",
            "end_tz_abbr": "EDT",
            "utc_offset": "-04:00",
        },
        "mentor_time": {
            "timezone": "Asia/Kolkata",
            "start_local": "2027-03-17T02:30:00+05:30",
            "end_local": "2027-03-17T03:30:00+05:30",
            "tz_abbr": "IST",
            "end_tz_abbr": "IST",
            "utc_offset": "+05:30",
        },
        "created_at_utc": "2027-03-10T12:00:00Z",
    }


def test_booking_wire_formats(client: TestClient, clock: FixedClock) -> None:
    clock.advance(timedelta(seconds=5, microseconds=123_456))
    body = post_booking(client, booking_body(DOC_EXAMPLE_START, timezone="Europe/London")).json()
    for field in ("start_utc", "end_utc", "created_at_utc"):
        assert re.match(UTC_FORMAT, body[field]), body[field]
    assert body["created_at_utc"] == "2027-03-10T12:00:05Z"
    for side in ("parent_time", "mentor_time"):
        assert set(body[side]) == LOCAL_TIMES_KEYS
        assert re.match(LOCAL_FORMAT, body[side]["start_local"])
        assert re.match(OFFSET_FORMAT, body[side]["utc_offset"])
    assert body["parent_time"]["start_local"] == "2027-03-16T21:00:00+00:00"


def test_get_booking_returns_the_same_object(client: TestClient) -> None:
    created = post_booking(client, booking_body(DOC_EXAMPLE_START)).json()
    fetched = client.get(f"/api/bookings/{created['id']}")
    assert fetched.status_code == 200
    assert fetched.json() == created


def test_email_is_trimmed_and_lower_cased(client: TestClient) -> None:
    body = post_booking(client, booking_body(DOC_EXAMPLE_START, email="  Dana@Example.COM ")).json()
    assert body["parent"]["email"] == "dana@example.com"


def test_notifications_are_logged_after_booking(
    client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    with caplog.at_level(logging.INFO, logger="app.notifications"):
        booking = post_booking(client, booking_body(DOC_EXAMPLE_START)).json()
    messages = [r.getMessage() for r in caplog.records if r.name == "app.notifications"]
    assert len(messages) == 2
    assert all(booking["class_link"] in m for m in messages)
    assert "5:00 PM to 6:00 PM EDT (UTC-04:00), New York time" in messages[0]
    assert "2:30 AM to 3:30 AM IST (UTC+05:30), India time" in messages[1]


def test_replay_with_the_same_key_returns_the_original(
    client: TestClient, seeded_database: Database
) -> None:
    key = new_key()
    first = post_booking(client, booking_body(DOC_EXAMPLE_START), key)
    replay = post_booking(client, booking_body(DOC_EXAMPLE_START), key)
    assert (first.status_code, replay.status_code) == (201, 200)
    assert replay.json() == first.json()
    assert _confirmed_count(seeded_database) == 1


def test_replay_succeeds_even_after_the_slot_closes(client: TestClient, clock: FixedClock) -> None:
    key = new_key()
    first = post_booking(client, booking_body("2027-03-10T14:00:00Z"), key)
    clock.advance(timedelta(minutes=30))  # now inside the two-hour notice period
    replay = post_booking(client, booking_body("2027-03-10T14:00:00Z"), key)
    assert replay.status_code == 200
    assert replay.json()["id"] == first.json()["id"]


@pytest.mark.parametrize(
    "changed",
    [
        booking_body("2027-03-16T22:00:00Z"),
        booking_body(DOC_EXAMPLE_START, email="someone.else@example.com"),
    ],
)
def test_same_key_with_a_different_slot_or_email_is_rejected(
    client: TestClient, changed: dict[str, object]
) -> None:
    key = new_key()
    assert post_booking(client, booking_body(DOC_EXAMPLE_START), key).status_code == 201
    response = post_booking(client, changed, key)
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "IDEMPOTENCY_KEY_REUSED"


def test_second_upcoming_booking_for_an_email_reveals_nothing(client: TestClient) -> None:
    first = post_booking(client, booking_body(DOC_EXAMPLE_START)).json()
    response = post_booking(
        client, booking_body("2027-03-18T21:00:00Z", email=" DANA@example.com", child_name="Mia")
    )
    assert response.status_code == 409
    assert response.json() == {
        "error": {
            "code": "ALREADY_BOOKED",
            "message": response.json()["error"]["message"],
            "details": {},
        }
    }
    assert first["id"] not in response.text
    assert "meet.codeyoung" not in response.text
    assert "Ananya" not in response.text


def test_same_email_can_book_again_after_the_class(client: TestClient, clock: FixedClock) -> None:
    assert post_booking(client, booking_body("2027-03-10T14:00:00Z")).status_code == 201
    clock.advance(timedelta(hours=3))  # the class ended at 15:00 UTC
    assert post_booking(client, booking_body("2027-03-12T21:00:00Z")).status_code == 201


@pytest.mark.parametrize(
    ("start", "reason"),
    [
        ("2027-03-16T21:30:00Z", "off_grid"),
        ("2027-03-16T21:00:30Z", "off_grid"),
        ("2027-03-09T21:00:00Z", "too_soon"),
        ("2027-03-10T13:00:00Z", "too_soon"),
        ("2027-03-24T12:00:00Z", "too_far"),
        ("2027-04-20T21:00:00Z", "too_far"),
    ],
)
def test_slot_not_bookable(client: TestClient, start: str, reason: str) -> None:
    response = post_booking(client, booking_body(start))
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "SLOT_NOT_BOOKABLE"
    assert response.json()["error"]["details"] == {"reason": reason}


def test_start_with_an_offset_is_normalized_to_utc(client: TestClient) -> None:
    response = post_booking(client, booking_body("2027-03-16T17:00:00-04:00"))
    assert response.status_code == 201
    assert response.json()["start_utc"] == DOC_EXAMPLE_START


def test_slot_taken_offers_the_nearest_open_times(client: TestClient) -> None:
    for i in range(4):  # the four night-shift mentors working Wednesday 17 March in India
        assert (
            post_booking(client, booking_body(DOC_EXAMPLE_START, email=f"p{i}@x.com")).status_code
            == 201
        )
    response = post_booking(client, booking_body(DOC_EXAMPLE_START, email="late@x.com"))
    assert response.status_code == 409
    error = response.json()["error"]
    assert error["code"] == "SLOT_UNAVAILABLE"
    assert error["details"]["requested_start_utc"] == DOC_EXAMPLE_START
    alternatives = error["details"]["alternatives"]
    assert [a["start_utc"] for a in alternatives] == [
        "2027-03-16T20:00:00Z",
        "2027-03-16T22:00:00Z",
        "2027-03-16T19:00:00Z",
    ]
    for alternative in alternatives:
        assert set(alternative) == SLOT_KEYS
        assert alternative["status"] == "available"
        assert alternative["tz_abbr"] == "EDT"
    assert alternatives[0]["start_local"] == "2027-03-16T16:00:00-04:00"

    # Each alternative is bookable in one step.
    retry = post_booking(client, booking_body(alternatives[0]["start_utc"], email="late@x.com"))
    assert retry.status_code == 201


def test_a_time_no_mentor_works_is_unavailable(client: TestClient) -> None:
    response = post_booking(client, booking_body("2027-03-16T08:00:00Z"))  # 1:30 PM in India
    assert response.status_code == 409
    error = response.json()["error"]
    assert error["code"] == "SLOT_UNAVAILABLE"
    # 04:00 is four hours away; 03:00 and 13:00 are both five, so the earlier comes first.
    assert [a["start_utc"] for a in error["details"]["alternatives"]] == [
        "2027-03-16T04:00:00Z",
        "2027-03-16T03:00:00Z",
        "2027-03-16T13:00:00Z",
    ]


def test_a_failed_booking_leaves_no_parent_behind(
    client: TestClient, seeded_database: Database
) -> None:
    post_booking(client, booking_body("2027-03-16T08:00:00Z"))
    with seeded_database.read_session() as session:
        assert list(session.scalars(select(Parent))) == []


@pytest.mark.parametrize(
    ("mutate", "field"),
    [
        (lambda b: b.update(start_utc="2027-03-16T21:00:00"), "start_utc"),  # no offset
        (lambda b: b.update(start_utc="next tuesday"), "start_utc"),
        (lambda b: b.pop("start_utc"), "start_utc"),
        (lambda b: b["parent"].update(email="not-an-email"), "parent.email"),
        (lambda b: b["parent"].update(name="   "), "parent.name"),
        (lambda b: b["parent"].update(name="x" * 81), "parent.name"),
        (lambda b: b["parent"].update(timezone="Mars/Olympus"), "parent.timezone"),
        (lambda b: b["child"].update(name=""), "child.name"),
        (lambda b: b["child"].update(grade=0), "child.grade"),
        (lambda b: b["child"].update(grade=13), "child.grade"),
    ],
)
def test_invalid_body(
    client: TestClient, mutate: Callable[[dict[str, Any]], object], field: str
) -> None:
    body = booking_body(DOC_EXAMPLE_START)
    mutate(body)
    response = post_booking(client, body)
    assert response.status_code == 422
    error = response.json()["error"]
    assert error["code"] == "VALIDATION_ERROR"
    assert field in [f["field"] for f in error["details"]["fields"]]


def test_grade_is_optional(client: TestClient) -> None:
    response = post_booking(client, booking_body(DOC_EXAMPLE_START, grade=None))
    assert response.status_code == 201
    assert response.json()["child"] == {"name": "Leo", "grade": None}


@pytest.mark.parametrize("key", [None, "short", "has a space!", "x" * 129, "key.with.dots"])
def test_idempotency_key_is_required_and_well_formed(client: TestClient, key: str | None) -> None:
    headers = {} if key is None else {"Idempotency-Key": key}
    response = client.post("/api/bookings", json=booking_body(DOC_EXAMPLE_START), headers=headers)
    assert response.status_code == 422
    error = response.json()["error"]
    assert error["code"] == "VALIDATION_ERROR"
    assert [f["field"] for f in error["details"]["fields"]] == ["Idempotency-Key"]


def test_a_uuid_is_a_valid_idempotency_key(client: TestClient) -> None:
    key = "3f2b8c1e-9d4a-4f6b-8e2a-7c5d1b0a9e3f"
    assert post_booking(client, booking_body(DOC_EXAMPLE_START), key).status_code == 201


def test_unknown_booking_is_not_found(client: TestClient) -> None:
    response = client.get("/api/bookings/bk_doesNotExist0000")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "BOOKING_NOT_FOUND"


def test_write_lock_timeout_is_busy(settings: Settings, clock: FixedClock, tmp_path: Path) -> None:
    database = Database(settings.database_url, busy_timeout_ms=100)
    with TestClient(create_app(settings, clock, database)) as client:
        blocker = sqlite3.connect(tmp_path / "test.db", isolation_level=None)
        blocker.execute("BEGIN IMMEDIATE")
        try:
            response = post_booking(client, booking_body(DOC_EXAMPLE_START))
        finally:
            blocker.execute("ROLLBACK")
            blocker.close()
        assert response.status_code == 503
        assert response.json()["error"]["code"] == "BUSY"
        # The same request goes through once the lock is free.
        assert post_booking(client, booking_body(DOC_EXAMPLE_START)).status_code == 201


def test_unexpected_errors_use_the_envelope(app: FastAPI, monkeypatch: pytest.MonkeyPatch) -> None:
    def broken(*_args: object) -> None:
        raise RuntimeError("boom")

    monkeypatch.setattr(app.state.services.availability, "list_slots", broken)
    with TestClient(app, raise_server_exceptions=False) as client:
        response = client.get("/api/slots", params={"tz": "UTC"})
    assert response.status_code == 500
    assert response.json()["error"]["code"] == "INTERNAL_ERROR"
    assert "boom" not in response.text


def test_unknown_route_uses_the_envelope(client: TestClient) -> None:
    response = client.get("/api/nothing-here")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "NOT_FOUND"


def test_health(client: TestClient) -> None:
    assert client.get("/api/health").json() == {"status": "ok"}
