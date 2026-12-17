"""Time zone helpers, checked against the worked examples in section 13 of the design."""

import time as time_module
import zoneinfo
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

import pytest

from app.domain.errors import InvalidInput
from app.domain.slots import MentorHours, WeeklyHours, working_slot_starts
from app.domain.timeutils import (
    format_offset,
    format_utc,
    is_known_zone,
    load_zone,
    local_date,
    local_day_bounds,
    render_local,
    resolve_date_range,
    wall_clock_to_utc,
)
from tests.support import utc

NEW_YORK = ZoneInfo("America/New_York")
LONDON = ZoneInfo("Europe/London")
PHOENIX = ZoneInfo("America/Phoenix")
DENVER = ZoneInfo("America/Denver")
KOLKATA = ZoneInfo("Asia/Kolkata")
HOUR = timedelta(hours=1)


def test_only_the_pinned_tz_database_is_used() -> None:
    assert zoneinfo.TZPATH == ()


def test_suite_runs_with_an_unusual_machine_zone() -> None:
    # Set in tests/__init__.py: Chatham Islands standard time is UTC+12:45.
    assert time_module.timezone == -(12 * 3600 + 45 * 60)


# Case 7: days that are not 24 hours.
@pytest.mark.parametrize(
    ("zone", "day", "hours"),
    [
        (NEW_YORK, date(2027, 3, 14), 23),
        (NEW_YORK, date(2027, 11, 7), 25),
        (NEW_YORK, date(2027, 3, 15), 24),
        (LONDON, date(2027, 3, 28), 23),
        (LONDON, date(2027, 10, 31), 25),
        (PHOENIX, date(2027, 3, 14), 24),
        (PHOENIX, date(2027, 11, 7), 24),
    ],
)
def test_local_day_length(zone: ZoneInfo, day: date, hours: int) -> None:
    start, end = local_day_bounds(day, zone)
    assert end - start == timedelta(hours=hours)


# Case 1: the US and the UK change on different dates.
@pytest.mark.parametrize(
    ("day", "hours_behind"),
    [
        (date(2027, 3, 10), 5),
        (date(2027, 3, 20), 4),
        (date(2027, 4, 5), 5),
        (date(2027, 10, 28), 5),
        (date(2027, 11, 3), 4),
        (date(2027, 11, 10), 5),
    ],
)
def test_new_york_behind_london(day: date, hours_behind: int) -> None:
    noon = datetime.combine(day, time(12), tzinfo=UTC)
    london_offset = noon.astimezone(LONDON).utcoffset()
    new_york_offset = noon.astimezone(NEW_YORK).utcoffset()
    assert london_offset is not None and new_york_offset is not None
    assert london_offset - new_york_offset == timedelta(hours=hours_behind)


# Case 6: booked before the change, held after it.
def test_booking_rendered_for_parent_and_mentor() -> None:
    start = wall_clock_to_utc(date(2027, 3, 16), time(17), NEW_YORK)
    assert start == utc(2027, 3, 16, 21)

    parent = render_local(start, start + HOUR, NEW_YORK)
    assert parent.timezone == "America/New_York"
    assert parent.start_local == "2027-03-16T17:00:00-04:00"
    assert parent.end_local == "2027-03-16T18:00:00-04:00"
    assert (parent.tz_abbr, parent.end_tz_abbr, parent.utc_offset) == ("EDT", "EDT", "-04:00")

    mentor = render_local(start, start + HOUR, KOLKATA)
    assert mentor.timezone == "Asia/Kolkata"
    assert mentor.start_local == "2027-03-17T02:30:00+05:30"
    assert mentor.end_local == "2027-03-17T03:30:00+05:30"
    assert (mentor.tz_abbr, mentor.end_tz_abbr, mentor.utc_offset) == ("IST", "IST", "+05:30")


# Case 2: a mentor's fixed hour moves on the parent's clock.
@pytest.mark.parametrize(
    ("india_date", "zone", "expected_local", "abbr"),
    [
        (date(2027, 3, 13), NEW_YORK, "2027-03-13T09:00:00-05:00", "EST"),
        (date(2027, 3, 15), NEW_YORK, "2027-03-15T10:00:00-04:00", "EDT"),
        (date(2027, 3, 27), LONDON, "2027-03-27T14:00:00+00:00", "GMT"),
        (date(2027, 3, 29), LONDON, "2027-03-29T15:00:00+01:00", "BST"),
        (date(2027, 3, 13), PHOENIX, "2027-03-13T07:00:00-07:00", "MST"),
        (date(2027, 3, 15), PHOENIX, "2027-03-15T07:00:00-07:00", "MST"),
        (date(2027, 3, 29), PHOENIX, "2027-03-29T07:00:00-07:00", "MST"),
        (date(2027, 7, 15), PHOENIX, "2027-07-15T07:00:00-07:00", "MST"),
    ],
)
def test_fixed_india_hour_seen_abroad(
    india_date: date, zone: ZoneInfo, expected_local: str, abbr: str
) -> None:
    start = wall_clock_to_utc(india_date, time(19, 30), KOLKATA)
    rendered = render_local(start, start + HOUR, zone)
    assert (rendered.start_local, rendered.tz_abbr) == (expected_local, abbr)


def _day_labels(day: date, zone: ZoneInfo) -> list[tuple[str, str]]:
    """(start_local, tz_abbr) for every hourly slot of a local day, as if a mentor always worked."""
    always = MentorHours(
        mentor_id=1,
        zone=ZoneInfo("UTC"),
        weekly=tuple(WeeklyHours(weekday, time(0), time(0)) for weekday in range(7)),
    )
    start, end = local_day_bounds(day, zone)
    labels = []
    for slot in sorted(working_slot_starts(always, start, end, HOUR)):
        rendered = render_local(slot, slot + HOUR, zone)
        labels.append((rendered.start_local, rendered.tz_abbr))
    return labels


# Case 3: the hour that does not exist.
def test_missing_hour_in_london_is_skipped() -> None:
    labels = _day_labels(date(2027, 3, 28), LONDON)
    assert labels[:2] == [
        ("2027-03-28T00:00:00+00:00", "GMT"),
        ("2027-03-28T02:00:00+01:00", "BST"),
    ]
    assert not any("T01:" in local for local, _ in labels)
    assert len(labels) == 23


def test_missing_hour_in_new_york_is_skipped() -> None:
    labels = _day_labels(date(2027, 3, 14), NEW_YORK)
    assert labels[1:3] == [
        ("2027-03-14T01:00:00-05:00", "EST"),
        ("2027-03-14T03:00:00-04:00", "EDT"),
    ]
    assert not any("T02:" in local for local, _ in labels)


# Case 4: the hour that happens twice.
def test_repeated_hour_in_london_is_listed_twice() -> None:
    first = render_local(utc(2027, 10, 31, 0), utc(2027, 10, 31, 1), LONDON)
    second = render_local(utc(2027, 10, 31, 1), utc(2027, 10, 31, 2), LONDON)
    assert (first.start_local, first.tz_abbr) == ("2027-10-31T01:00:00+01:00", "BST")
    assert (second.start_local, second.tz_abbr) == ("2027-10-31T01:00:00+00:00", "GMT")
    labels = _day_labels(date(2027, 10, 31), LONDON)
    assert ("2027-10-31T01:00:00+01:00", "BST") in labels
    assert ("2027-10-31T01:00:00+00:00", "GMT") in labels
    assert len(labels) == 25


def test_repeated_hour_in_new_york_is_listed_twice() -> None:
    first = render_local(utc(2027, 11, 7, 5), utc(2027, 11, 7, 6), NEW_YORK)
    second = render_local(utc(2027, 11, 7, 6), utc(2027, 11, 7, 7), NEW_YORK)
    assert (first.start_local, first.tz_abbr) == ("2027-11-07T01:00:00-04:00", "EDT")
    assert (second.start_local, second.tz_abbr) == ("2027-11-07T01:00:00-05:00", "EST")


# Case 5: a class that spans the change.
def test_class_spanning_spring_change_carries_both_abbreviations() -> None:
    rendered = render_local(utc(2027, 3, 28, 0), utc(2027, 3, 28, 1), LONDON)
    assert rendered.start_local == "2027-03-28T00:00:00+00:00"
    assert rendered.end_local == "2027-03-28T02:00:00+01:00"
    assert (rendered.tz_abbr, rendered.end_tz_abbr, rendered.utc_offset) == ("GMT", "BST", "+00:00")


def test_class_spanning_autumn_change_carries_both_abbreviations() -> None:
    rendered = render_local(utc(2027, 10, 31, 0), utc(2027, 10, 31, 1), LONDON)
    assert rendered.start_local == "2027-10-31T01:00:00+01:00"
    assert rendered.end_local == "2027-10-31T01:00:00+00:00"
    assert (rendered.tz_abbr, rendered.end_tz_abbr) == ("BST", "GMT")


# Case 8: one parent date, two mentor dates.
@pytest.mark.parametrize(
    ("parent_day", "expected_india"),
    [
        (date(2027, 3, 16), "2027-03-17T05:30:00+05:30"),  # 8:00 PM EDT
        (date(2027, 3, 9), "2027-03-10T06:30:00+05:30"),  # 8:00 PM EST
    ],
)
def test_evening_in_new_york_is_next_morning_in_india(
    parent_day: date, expected_india: str
) -> None:
    start = wall_clock_to_utc(parent_day, time(20), NEW_YORK)
    assert render_local(start, start + HOUR, KOLKATA).start_local == expected_india


# Case 10: zones that never change.
def test_phoenix_and_denver_part_ways_on_14_march() -> None:
    before = utc(2027, 3, 10, 12)
    after = utc(2027, 3, 15, 12)
    assert before.astimezone(PHOENIX).utcoffset() == before.astimezone(DENVER).utcoffset()
    assert after.astimezone(PHOENIX).utcoffset() == timedelta(hours=-7)
    assert after.astimezone(DENVER).utcoffset() == timedelta(hours=-6)


# Case 11: "today" depends on where you are.
def test_today_differs_between_new_york_and_india() -> None:
    instant = utc(2027, 3, 16, 21)
    assert local_date(instant, NEW_YORK) == date(2027, 3, 16)
    assert local_date(instant, KOLKATA) == date(2027, 3, 17)


# Trap 15: Python adds time on the wall clock.
def test_adding_24_hours_to_a_local_time_is_not_24_real_hours() -> None:
    noon = datetime(2027, 3, 13, 12, tzinfo=NEW_YORK)
    next_noon = noon + timedelta(hours=24)
    assert next_noon.hour == 12
    assert next_noon - noon == timedelta(days=1)  # Python compares wall clocks here
    assert next_noon.astimezone(UTC) - noon.astimezone(UTC) == timedelta(hours=23)
    start, end = local_day_bounds(date(2027, 3, 14), NEW_YORK)
    assert end - start == timedelta(hours=23)


# Trap 16: Python accepts impossible local times; the one helper resolves them on purpose.
def test_skipped_wall_time_moves_past_the_gap() -> None:
    instant = wall_clock_to_utc(date(2027, 3, 14), time(2, 30), NEW_YORK)
    assert instant == utc(2027, 3, 14, 7, 30)
    assert instant.astimezone(NEW_YORK).isoformat() == "2027-03-14T03:30:00-04:00"


def test_repeated_wall_time_means_the_first_occurrence() -> None:
    instant = wall_clock_to_utc(date(2027, 11, 7), time(1, 30), NEW_YORK)
    assert instant == utc(2027, 11, 7, 5, 30)
    assert instant.astimezone(NEW_YORK).tzname() == "EDT"


@pytest.mark.parametrize(
    "name", ["America/New_York", "Europe/London", "Europe/Dublin", "America/Phoenix", "UTC"]
)
def test_known_zones_load(name: str) -> None:
    assert is_known_zone(name)
    assert load_zone(name).key == name


@pytest.mark.parametrize(
    "name",
    ["", "America", "america/new_york", "Mars/Olympus", "../etc/passwd", "zone1970.tab", "EDT"],
)
def test_unknown_zones_are_rejected(name: str) -> None:
    assert not is_known_zone(name)
    with pytest.raises(ValueError):
        load_zone(name)


@pytest.mark.parametrize(
    ("offset", "text"),
    [
        (timedelta(hours=-4), "-04:00"),
        (timedelta(hours=5, minutes=30), "+05:30"),
        (timedelta(0), "+00:00"),
        (timedelta(hours=-9, minutes=-30), "-09:30"),
        (timedelta(hours=12, minutes=45), "+12:45"),
    ],
)
def test_format_offset(offset: timedelta, text: str) -> None:
    assert format_offset(offset) == text


def test_format_utc_ends_in_z_with_whole_seconds() -> None:
    instant = datetime(2027, 3, 10, 15, 4, 5, 999_999, tzinfo=UTC)
    assert format_utc(instant) == "2027-03-10T15:04:05Z"
    assert format_utc(instant.astimezone(KOLKATA)) == "2027-03-10T15:04:05Z"


def test_date_range_defaults_to_a_fortnight_from_today() -> None:
    dates = resolve_date_range(None, None, today=date(2027, 3, 10), default_days=14, max_days=14)
    assert (dates[0], dates[-1], len(dates)) == (date(2027, 3, 10), date(2027, 3, 23), 14)


@pytest.mark.parametrize(
    ("first", "last"),
    [(date(2027, 3, 12), date(2027, 3, 11)), (date(2027, 3, 1), date(2027, 3, 15))],
)
def test_date_range_rejects_backwards_and_overlong_ranges(first: date, last: date) -> None:
    with pytest.raises(InvalidInput):
        resolve_date_range(first, last, today=date(2027, 3, 10), default_days=14, max_days=14)


def test_date_range_allows_exactly_the_maximum() -> None:
    dates = resolve_date_range(
        date(2027, 3, 1), date(2027, 3, 14), today=date(2027, 3, 10), default_days=14, max_days=14
    )
    assert len(dates) == 14
