"""Slot generation and rendering for every zone and date in the design's test matrix."""

from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

import pytest

from app.domain.slots import MentorHours, WeeklyHours, working_slot_starts
from app.domain.timeutils import local_date, local_day_bounds, render_local

HOUR = timedelta(hours=1)

ZONES = [
    "America/New_York",
    "America/Chicago",
    "America/Denver",
    "America/Phoenix",
    "America/Los_Angeles",
    "Pacific/Honolulu",
    "Europe/London",
    "Europe/Dublin",
    "Asia/Kolkata",
]
DATES = [
    date(2027, 3, 13),
    date(2027, 3, 14),
    date(2027, 3, 15),
    date(2027, 3, 27),
    date(2027, 3, 28),
    date(2027, 3, 29),
    date(2027, 10, 30),
    date(2027, 10, 31),
    date(2027, 11, 1),
    date(2027, 11, 6),
    date(2027, 11, 7),
    date(2027, 11, 8),
    date(2027, 1, 15),  # midwinter
    date(2027, 7, 15),  # midsummer
]

# A mentor in UTC who works around the clock, so every grid slot of the day is generated.
ALWAYS = MentorHours(
    mentor_id=1,
    zone=ZoneInfo("UTC"),
    weekly=tuple(WeeklyHours(weekday, time(0), time(0)) for weekday in range(7)),
)


def _slots_of_day(day: date, zone: ZoneInfo) -> list[datetime]:
    start, end = local_day_bounds(day, zone)
    return sorted(working_slot_starts(ALWAYS, start, end, HOUR))


@pytest.mark.parametrize("day", DATES, ids=str)
@pytest.mark.parametrize("zone_name", ZONES)
def test_consecutive_days_tile_without_gap_or_overlap(zone_name: str, day: date) -> None:
    zone = ZoneInfo(zone_name)
    start, end = local_day_bounds(day, zone)
    next_start, _ = local_day_bounds(day + timedelta(days=1), zone)
    assert end == next_start
    assert start.astimezone(zone).date() == day
    assert start.astimezone(zone).time() == time(0)
    assert local_date(end - timedelta(microseconds=1), zone) == day


@pytest.mark.parametrize("day", DATES, ids=str)
@pytest.mark.parametrize("zone_name", ZONES)
def test_every_slot_renders_back_to_its_instant(zone_name: str, day: date) -> None:
    zone = ZoneInfo(zone_name)
    slots = _slots_of_day(day, zone)
    assert slots, "a day always has slots for a mentor who always works"
    for slot in slots:
        rendered = render_local(slot, slot + HOUR, zone)
        assert datetime.fromisoformat(rendered.start_local) == slot
        assert datetime.fromisoformat(rendered.end_local) == slot + HOUR
        assert datetime.fromisoformat(rendered.start_local).date() == day


@pytest.mark.parametrize("day", DATES, ids=str)
@pytest.mark.parametrize("zone_name", ZONES)
def test_no_two_slots_in_a_day_share_a_label(zone_name: str, day: date) -> None:
    zone = ZoneInfo(zone_name)
    labels = []
    for slot in _slots_of_day(day, zone):
        rendered = render_local(slot, slot + HOUR, zone)
        wall_clock = datetime.fromisoformat(rendered.start_local).time()
        labels.append((wall_clock, rendered.tz_abbr))
    assert len(labels) == len(set(labels))
