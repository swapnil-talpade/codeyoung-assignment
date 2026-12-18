"""The slot grid, rule expansion and slot status."""

from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

import pytest

from app.domain.assignment import Commitments, ConfirmedClass
from app.domain.errors import NotBookableReason, SlotNotBookable
from app.domain.slots import (
    MentorHours,
    SlotState,
    SlotStatus,
    WeeklyHours,
    bookable_dates,
    check_bookable,
    is_on_grid,
    nearest_available,
    slot_states,
    working_slot_starts,
    working_windows,
)
from app.seed import EARLY_MORNING, EVENING, NIGHT
from tests.support import NOW, utc

HOUR = timedelta(hours=1)
KOLKATA = ZoneInfo("Asia/Kolkata")
LONDON = ZoneInfo("Europe/London")
TUESDAY, WEDNESDAY = 1, 2


def every_day(start: time, end: time) -> tuple[WeeklyHours, ...]:
    return tuple(WeeklyHours(weekday, start, end) for weekday in range(7))


def mentor(
    mentor_id: int, weekly: tuple[WeeklyHours, ...], zone: ZoneInfo = KOLKATA
) -> MentorHours:
    return MentorHours(mentor_id=mentor_id, zone=zone, weekly=weekly)


@pytest.mark.parametrize(
    ("instant", "on_grid"),
    [
        (utc(2027, 3, 16, 21), True),
        (utc(2027, 3, 16, 21, 30), False),
        (utc(2027, 3, 16, 21) + timedelta(seconds=1), False),
        (utc(2027, 3, 16, 21) + timedelta(microseconds=1), False),
        (datetime(2027, 3, 17, 2, 30, tzinfo=KOLKATA), True),  # 21:00 UTC
    ],
)
def test_grid_alignment(instant: datetime, on_grid: bool) -> None:
    assert is_on_grid(instant, HOUR) is on_grid


def test_grid_follows_the_slot_length() -> None:
    assert is_on_grid(utc(2027, 3, 16, 21, 30), timedelta(minutes=30))


@pytest.mark.parametrize(
    ("start", "reason"),
    [
        (utc(2027, 3, 16, 21, 30), NotBookableReason.OFF_GRID),
        (utc(2027, 3, 9, 12), NotBookableReason.TOO_SOON),  # in the past
        (utc(2027, 3, 10, 13), NotBookableReason.TOO_SOON),  # one hour of notice
        (utc(2027, 3, 24, 12), NotBookableReason.TOO_FAR),  # exactly 14 days ahead
    ],
)
def test_check_bookable_rejects(start: datetime, reason: NotBookableReason) -> None:
    with pytest.raises(SlotNotBookable) as raised:
        check_bookable(start, NOW, HOUR, timedelta(hours=2), timedelta(days=14))
    assert raised.value.reason is reason


@pytest.mark.parametrize(
    ("now", "zone", "count"),
    [
        (utc(2027, 3, 10, 12), "UTC", 15),  # ends at noon on the fifteenth date
        (utc(2027, 3, 16, 21), "Asia/Kolkata", 15),
        # 11:30 PM in New York on 6 March; the clocks go forward on the 14th, so 14 days
        # of 24 hours end at 12:30 AM on the 21st, a sixteenth date.
        (utc(2027, 3, 7, 4, 30), "America/New_York", 16),
        # 12:30 AM in London on 20 October; the clocks go back on the 31st, so the end
        # is 11:30 PM on 2 November, the fourteenth date.
        (utc(2027, 10, 19, 23, 30), "Europe/London", 14),
    ],
)
def test_bookable_dates_counts_the_dates_the_horizon_reaches(
    now: datetime, zone: str, count: int
) -> None:
    assert bookable_dates(now, timedelta(days=14), ZoneInfo(zone)) == count


@pytest.mark.parametrize("start", [utc(2027, 3, 10, 14), utc(2027, 3, 24, 11)])
def test_check_bookable_accepts_the_edges(start: datetime) -> None:
    check_bookable(start, NOW, HOUR, timedelta(hours=2), timedelta(days=14))


# Seed shifts, placed on Tuesday 16 and Wednesday 17 March 2027 (India dates).
@pytest.mark.parametrize(
    ("shift", "india_day", "window", "first_slot", "slot_count"),
    [
        # Ends after India midnight: the weekday is the one at 18:30.
        (EVENING, date(2027, 3, 16), (utc(2027, 3, 16, 13), utc(2027, 3, 16, 19)), 13, 6),
        (NIGHT, date(2027, 3, 17), (utc(2027, 3, 16, 19), utc(2027, 3, 17, 0)), 19, 5),
        (EARLY_MORNING, date(2027, 3, 17), (utc(2027, 3, 17, 0), utc(2027, 3, 17, 5)), 0, 5),
    ],
)
def test_seed_shift_expansion(
    shift: tuple[time, time],
    india_day: date,
    window: tuple[datetime, datetime],
    first_slot: int,
    slot_count: int,
) -> None:
    hours = (WeeklyHours(india_day.weekday(), *shift),)
    assert working_windows(hours, KOLKATA, india_day, india_day) == [window]
    slots = sorted(working_slot_starts(mentor(1, hours), window[0] - HOUR, window[1] + HOUR, HOUR))
    assert len(slots) == slot_count
    assert slots[0].hour == first_slot
    assert slots[-1] + HOUR == window[1]  # the last slot ends exactly when the shift does


def test_a_day_off_has_no_window() -> None:
    hours = (WeeklyHours(TUESDAY, *EVENING),)
    assert working_windows(hours, KOLKATA, date(2027, 3, 17), date(2027, 3, 17)) == []


def test_window_from_the_mentors_previous_date_is_found() -> None:
    # 22:30 to 02:30 India time on Monday 15 March is 17:00 to 21:00 UTC. Asking from
    # 20:00 UTC, already Tuesday 01:30 in India, must still find Monday's window.
    hours = (WeeklyHours(0, time(22, 30), time(2, 30)),)
    starts = working_slot_starts(mentor(1, hours), utc(2027, 3, 15, 20), utc(2027, 3, 15, 23), HOUR)
    assert starts == {utc(2027, 3, 15, 20)}


def test_mentor_in_a_zone_with_clock_changes() -> None:
    # A hypothetical London mentor working 17:00 to 20:00 every day: the hours stay put on
    # their clock and move an hour earlier in UTC once the UK goes forward on 28 March.
    london_mentor = mentor(1, every_day(time(17), time(20)), zone=LONDON)
    saturday = working_slot_starts(london_mentor, utc(2027, 3, 27), utc(2027, 3, 28), HOUR)
    monday = working_slot_starts(london_mentor, utc(2027, 3, 29), utc(2027, 3, 30), HOUR)
    assert sorted(s.hour for s in saturday) == [17, 18, 19]
    assert sorted(s.hour for s in monday) == [16, 17, 18]


def test_window_that_starts_in_the_missing_hour() -> None:
    # 00:30 GMT to 03:30 BST on 28 March is only two real hours: 00:30 to 02:30 UTC.
    london_mentor = mentor(1, every_day(time(0, 30), time(3, 30)), zone=LONDON)
    starts = working_slot_starts(london_mentor, utc(2027, 3, 28), utc(2027, 3, 28, 6), HOUR)
    assert starts == {utc(2027, 3, 28, 1)}


def test_slot_states_mark_full_and_omit_unworked_times() -> None:
    night = every_day(*NIGHT)
    mentors = [mentor(1, night), mentor(2, night)]
    india_day = date(2027, 3, 17)
    commitments = Commitments(
        [
            ConfirmedClass(1, utc(2027, 3, 16, 21), india_day, 1),
            ConfirmedClass(2, utc(2027, 3, 16, 21), india_day, 1),
            ConfirmedClass(2, utc(2027, 3, 16, 22), india_day, 2),
        ]
    )
    states = slot_states(mentors, commitments, utc(2027, 3, 16, 18), utc(2027, 3, 17, 1), HOUR, 2)
    by_hour = {s.start_utc.hour: s for s in states}
    assert sorted(by_hour) == [19, 20, 21, 22, 23]  # 18:00 and 00:00 UTC: nobody works
    assert by_hour[21].status is SlotStatus.FULL  # both teaching
    assert by_hour[22].eligible_mentor_ids == (1,)  # mentor 2 teaching
    assert by_hour[23].eligible_mentor_ids == (1,)  # mentor 2 at the cap for 17 March
    assert by_hour[19].eligible_mentor_ids == (1,)


def _state(hour: int, available: bool = True) -> SlotState:
    start = utc(2027, 3, 16, hour)
    return SlotState(start, start + HOUR, (1,) if available else ())


def test_nearest_available_prefers_closest_then_earlier() -> None:
    states = [_state(h) for h in (14, 16, 17, 19, 20, 22)] + [_state(18, available=False)]
    nearest = nearest_available(states, utc(2027, 3, 16, 18), limit=3)
    assert [s.start_utc.hour for s in nearest] == [17, 19, 16]


def test_nearest_available_never_offers_the_requested_slot() -> None:
    states = [_state(18), _state(19)]
    assert [s.start_utc.hour for s in nearest_available(states, utc(2027, 3, 16, 18), 3)] == [19]
