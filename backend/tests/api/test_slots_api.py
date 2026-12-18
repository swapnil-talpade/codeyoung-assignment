"""GET /api/slots."""

import re
from datetime import timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.support import (
    LOCAL_FORMAT,
    OFFSET_FORMAT,
    SLOT_KEYS,
    UTC_FORMAT,
    FixedClock,
    booking_body,
    post_booking,
    utc,
)


def _slots(client: TestClient, **params: str) -> dict[str, Any]:
    response = client.get("/api/slots", params=params)
    assert response.status_code == 200, response.text
    return response.json()


def _day(body: dict[str, Any], date: str) -> dict[str, Any]:
    return next(d for d in body["days"] if d["date"] == date)


def test_slots_are_grouped_by_the_parents_local_date(client: TestClient) -> None:
    body = _slots(client, tz="America/New_York", **{"from": "2027-03-16", "to": "2027-03-18"})
    assert body["timezone"] == "America/New_York"
    assert (body["from"], body["to"]) == ("2027-03-16", "2027-03-18")
    assert [d["date"] for d in body["days"]] == ["2027-03-16", "2027-03-17", "2027-03-18"]
    for day in body["days"]:
        assert day["slots"], "seed mentors work every day"
        for slot in day["slots"]:
            assert slot["start_local"].startswith(day["date"])
        starts = [s["start_utc"] for s in day["slots"]]
        assert starts == sorted(starts)
        assert day["available_count"] == sum(s["status"] == "available" for s in day["slots"])


def test_slot_wire_formats(client: TestClient) -> None:
    body = _slots(client, tz="Europe/London", **{"from": "2027-03-16", "to": "2027-03-16"})
    slot = next(s for s in body["days"][0]["slots"] if s["start_utc"] == "2027-03-16T19:00:00Z")
    assert slot == {
        "start_utc": "2027-03-16T19:00:00Z",
        "end_utc": "2027-03-16T20:00:00Z",
        "start_local": "2027-03-16T19:00:00+00:00",  # a zero offset is not written as Z
        "end_local": "2027-03-16T20:00:00+00:00",
        "tz_abbr": "GMT",
        "end_tz_abbr": "GMT",
        "utc_offset": "+00:00",
        "status": "available",
    }
    for day in body["days"]:
        for s in day["slots"]:
            assert set(s) == SLOT_KEYS
            assert re.match(UTC_FORMAT, s["start_utc"]) and re.match(UTC_FORMAT, s["end_utc"])
            assert re.match(LOCAL_FORMAT, s["start_local"])
            assert re.match(LOCAL_FORMAT, s["end_local"])
            assert re.match(OFFSET_FORMAT, s["utc_offset"])


def test_new_york_day_lists_every_worked_hour(client: TestClient) -> None:
    body = _slots(client, tz="America/New_York", **{"from": "2027-03-16", "to": "2027-03-16"})
    hours = [s["start_local"][11:16] for s in body["days"][0]["slots"]]
    # Early-morning shift until 1 AM EDT, then nobody until 9 AM, then evening and night.
    assert hours == ["00:00"] + [f"{h:02d}:00" for h in range(9, 24)]
    assert body["days"][0]["available_count"] == 16


def test_a_slot_turns_full_when_every_working_mentor_is_teaching(client: TestClient) -> None:
    # Wednesday 17 March in India: the four night-shift mentors all work.
    for i in range(4):
        response = post_booking(client, booking_body("2027-03-16T21:00:00Z", email=f"p{i}@x.com"))
        assert response.status_code == 201
    body = _slots(client, tz="America/New_York", **{"from": "2027-03-16", "to": "2027-03-16"})
    day = body["days"][0]
    by_start = {s["start_utc"]: s for s in day["slots"]}
    assert by_start["2027-03-16T21:00:00Z"]["status"] == "full"
    assert by_start["2027-03-16T20:00:00Z"]["status"] == "available"
    assert day["available_count"] == 15


def test_a_day_turns_full_when_every_mentor_reaches_the_cap(client: TestClient) -> None:
    # Eight bookings fill the four night mentors' two seats each for 17 March in India.
    for i, hour in enumerate([19, 19, 19, 19, 20, 20, 20, 20]):
        response = post_booking(
            client, booking_body(f"2027-03-16T{hour}:00:00Z", email=f"p{i}@x.com")
        )
        assert response.status_code == 201, response.text
    body = _slots(client, tz="America/New_York", **{"from": "2027-03-16", "to": "2027-03-16"})
    by_start = {s["start_utc"]: s for s in body["days"][0]["slots"]}
    for hour in range(19, 24):  # the night shift: 3 PM to 7 PM in New York
        assert by_start[f"2027-03-16T{hour}:00:00Z"]["status"] == "full"
    # 18:00 UTC is 11:30 PM on 16 March in India, a different day for the cap.
    assert by_start["2027-03-16T18:00:00Z"]["status"] == "available"


def test_slots_inside_the_notice_period_are_not_listed(client: TestClient) -> None:
    body = _slots(client, tz="UTC", **{"from": "2027-03-10", "to": "2027-03-10"})
    starts = [s["start_utc"] for s in body["days"][0]["slots"]]
    assert starts[0] == "2027-03-10T14:00:00Z"  # now is 12:00 UTC, two hours' notice


def test_slots_beyond_the_horizon_are_not_listed(client: TestClient) -> None:
    body = _slots(client, tz="UTC", **{"from": "2027-03-23", "to": "2027-03-24"})
    last_day, beyond = body["days"]
    assert last_day["slots"][-1]["start_utc"] < "2027-03-24T12:00:00Z"
    assert all(s["start_utc"] < "2027-03-24T12:00:00Z" for s in beyond["slots"])


def test_defaults_to_every_date_a_class_can_be_booked_on_in_the_parents_zone(
    client: TestClient, clock: FixedClock
) -> None:
    clock.set(utc(2027, 3, 16, 21))  # still Tuesday in New York, already Wednesday in India
    new_york = _slots(client, tz="America/New_York")
    india = _slots(client, tz="Asia/Kolkata")
    # The horizon ends at 5:00 PM on 30 March in New York, 2:30 AM on the 31st in India.
    assert (new_york["from"], new_york["to"]) == ("2027-03-16", "2027-03-30")
    assert (india["from"], india["to"]) == ("2027-03-17", "2027-03-31")
    assert len(new_york["days"]) == 15


def test_the_last_slot_that_can_be_booked_is_listed_by_default(
    client: TestClient, clock: FixedClock
) -> None:
    clock.set(utc(2027, 3, 16, 21))
    listed = [
        s["start_utc"]
        for day in _slots(client, tz="America/New_York")["days"]
        for s in day["slots"]
    ]
    assert listed[-1] == "2027-03-30T20:00:00Z"  # an hour inside the horizon

    booked = post_booking(client, booking_body(listed[-1]))
    assert booked.status_code == 201, booked.text
    refused = post_booking(client, booking_body("2027-03-30T21:00:00Z", email="other@example.com"))
    assert refused.json()["error"]["code"] == "SLOT_NOT_BOOKABLE"


def test_a_range_cannot_be_longer_than_the_dates_that_can_be_booked(client: TestClient) -> None:
    whole = client.get("/api/slots", params={"tz": "UTC", "from": "2027-03-10", "to": "2027-03-24"})
    assert whole.status_code == 200
    longer = client.get(
        "/api/slots", params={"tz": "UTC", "from": "2027-03-10", "to": "2027-03-25"}
    )
    assert longer.status_code == 422
    assert longer.json()["error"]["details"]["fields"] == [
        {"field": "to", "message": "The range may not be longer than 15 days."}
    ]


def test_london_spring_forward_day(client: TestClient, clock: FixedClock) -> None:
    clock.set(utc(2027, 3, 20, 12))
    body = _slots(client, tz="Europe/London", **{"from": "2027-03-28", "to": "2027-03-28"})
    first, second = body["days"][0]["slots"][:2]
    assert (first["start_local"], first["tz_abbr"], first["end_tz_abbr"]) == (
        "2027-03-28T00:00:00+00:00",
        "GMT",
        "BST",
    )
    assert first["end_local"] == "2027-03-28T02:00:00+01:00"
    assert (second["start_local"], second["tz_abbr"]) == ("2027-03-28T02:00:00+01:00", "BST")


def test_london_fall_back_day_lists_both_1_am_slots(client: TestClient, clock: FixedClock) -> None:
    clock.set(utc(2027, 10, 25, 12))
    body = _slots(client, tz="Europe/London", **{"from": "2027-10-31", "to": "2027-10-31"})
    labels = [(s["start_local"], s["tz_abbr"]) for s in body["days"][0]["slots"]]
    assert labels[:3] == [
        ("2027-10-31T00:00:00+01:00", "BST"),
        ("2027-10-31T01:00:00+01:00", "BST"),
        ("2027-10-31T01:00:00+00:00", "GMT"),
    ]


def test_new_york_shifts_across_14_march_while_london_stays(
    client: TestClient, clock: FixedClock
) -> None:
    # The evening shift starts at 13:00 UTC all year; the local label moves only where
    # the clocks change.
    clock.set(utc(2027, 3, 12, 12))
    ny = _slots(client, tz="America/New_York", **{"from": "2027-03-13", "to": "2027-03-15"})
    london = _slots(client, tz="Europe/London", **{"from": "2027-03-13", "to": "2027-03-15"})

    def first_evening(body: dict[str, Any], date: str) -> str:
        slots = _day(body, date)["slots"]
        return next(s["start_local"] for s in slots if s["start_utc"].endswith("T13:00:00Z"))

    assert first_evening(ny, "2027-03-13") == "2027-03-13T08:00:00-05:00"
    assert first_evening(ny, "2027-03-15") == "2027-03-15T09:00:00-04:00"
    assert first_evening(london, "2027-03-13") == "2027-03-13T13:00:00+00:00"
    assert first_evening(london, "2027-03-15") == "2027-03-15T13:00:00+00:00"


@pytest.mark.parametrize(
    ("params", "field"),
    [
        ({"tz": "Mars/Olympus"}, "tz"),
        ({"tz": "EST5EDT/Nowhere"}, "tz"),
        ({}, "tz"),
        ({"tz": "UTC", "from": "2027-02-30"}, "from"),
        ({"tz": "UTC", "from": "16/03/2027"}, "from"),
        ({"tz": "UTC", "from": "2027-03-12", "to": "2027-03-11"}, "to"),
        # Dates so near the edge of the calendar that adding a day would overflow.
        ({"tz": "Asia/Kolkata", "from": "9999-12-25"}, "from"),
        ({"tz": "Asia/Kolkata", "from": "0001-01-01"}, "from"),
        ({"tz": "UTC", "from": "9999-12-31", "to": "9999-12-31"}, "to"),
    ],
)
def test_invalid_parameters(client: TestClient, params: dict[str, str], field: str) -> None:
    response = client.get("/api/slots", params=params)
    assert response.status_code == 422
    error = response.json()["error"]
    assert error["code"] == "VALIDATION_ERROR"
    assert field in [f["field"] for f in error["details"]["fields"]]


def test_a_past_range_returns_empty_days(client: TestClient) -> None:
    body = _slots(client, tz="UTC", **{"from": "2027-03-01", "to": "2027-03-02"})
    assert [d["slots"] for d in body["days"]] == [[], []]
    assert [d["available_count"] for d in body["days"]] == [0, 0]


def test_horizon_is_measured_from_now(client: TestClient, clock: FixedClock) -> None:
    clock.advance(timedelta(days=1))
    body = _slots(client, tz="UTC", **{"from": "2027-03-11", "to": "2027-03-11"})
    assert body["days"][0]["slots"][0]["start_utc"] == "2027-03-11T14:00:00Z"
