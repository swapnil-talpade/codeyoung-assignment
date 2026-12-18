"""The slot grid, mentors' weekly hours laid over it, and the status of each slot.

A slot is a fixed-length interval starting on one global UTC grid (with 60-minute slots,
every UTC hour). Nothing is stored about slots: they are computed from weekly hours and
confirmed classes each time they are asked for.
"""

from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from enum import StrEnum
from zoneinfo import ZoneInfo

from app.domain.assignment import Commitments, is_eligible
from app.domain.errors import NotBookableReason, SlotNotBookable
from app.domain.timeutils import LocalTimes, local_date, render_local, wall_clock_to_utc

GRID_ORIGIN = datetime(1970, 1, 1, tzinfo=UTC)


class SlotStatus(StrEnum):
    AVAILABLE = "available"  # at least one mentor can take it
    FULL = "full"  # mentors work then, but each is teaching or at the day's cap


@dataclass(frozen=True)
class WeeklyHours:
    """A weekly working window on the mentor's own wall clock.

    ``weekday`` (0 is Monday) is the weekday of the window's start on the mentor's
    calendar. An ``end_time`` at or before ``start_time`` means the window ends the next day.
    """

    weekday: int
    start_time: time
    end_time: time


@dataclass(frozen=True)
class MentorHours:
    mentor_id: int
    zone: ZoneInfo
    weekly: tuple[WeeklyHours, ...]


@dataclass(frozen=True)
class SlotState:
    start_utc: datetime
    end_utc: datetime
    eligible_mentor_ids: tuple[int, ...]

    @property
    def status(self) -> SlotStatus:
        return SlotStatus.AVAILABLE if self.eligible_mentor_ids else SlotStatus.FULL


@dataclass(frozen=True)
class SlotView:
    """A slot as a viewer in one zone sees it."""

    start_utc: datetime
    end_utc: datetime
    status: SlotStatus
    local: LocalTimes


def is_on_grid(instant: datetime, slot_length: timedelta) -> bool:
    return (instant - GRID_ORIGIN) % slot_length == timedelta(0)


def _grid_ceiling(instant: datetime, slot_length: timedelta) -> datetime:
    """The first grid point at or after ``instant``."""
    remainder = (instant - GRID_ORIGIN) % slot_length
    return instant if not remainder else instant + (slot_length - remainder)


def bookable_range(
    now: datetime, min_notice: timedelta, horizon: timedelta
) -> tuple[datetime, datetime]:
    """The span in which a slot may start at ``now``: from the notice period to the horizon.

    The end is exclusive.
    """
    return now + min_notice, now + horizon


def bookable_dates(now: datetime, horizon: timedelta, zone: ZoneInfo) -> int:
    """How many of the zone's calendar dates, today included, the horizon reaches.

    A 14-day horizon ends at this time of day on the fifteenth date, so the count is as
    a rule one more than the horizon has days. A clock change on the way can move the
    end across midnight, and the count with it.
    """
    return (local_date(now + horizon, zone) - local_date(now, zone)).days + 1


def check_bookable(
    start_utc: datetime,
    now: datetime,
    slot_length: timedelta,
    min_notice: timedelta,
    horizon: timedelta,
) -> None:
    """Rules about the instant itself, which need no data. Raises ``SlotNotBookable``."""
    if not is_on_grid(start_utc, slot_length):
        raise SlotNotBookable(NotBookableReason.OFF_GRID)
    earliest, latest = bookable_range(now, min_notice, horizon)
    if start_utc < earliest:
        raise SlotNotBookable(NotBookableReason.TOO_SOON)
    if start_utc >= latest:
        raise SlotNotBookable(NotBookableReason.TOO_FAR)


def working_windows(
    weekly: Sequence[WeeklyHours], zone: ZoneInfo, first_day: date, last_day: date
) -> list[tuple[datetime, datetime]]:
    """Weekly hours placed on each of the mentor's dates from first_day to last_day.

    Each window is converted to UTC on its own date, so a window keeps its wall-clock hours
    across a clock change and moves in UTC instead.
    """
    windows = []
    day = first_day
    while day <= last_day:
        for hours in weekly:
            if hours.weekday != day.weekday():
                continue
            ends_next_day = hours.end_time <= hours.start_time
            end_day = day + timedelta(days=1) if ends_next_day else day
            windows.append(
                (
                    wall_clock_to_utc(day, hours.start_time, zone),
                    wall_clock_to_utc(end_day, hours.end_time, zone),
                )
            )
        day += timedelta(days=1)
    return windows


def working_slot_starts(
    mentor: MentorHours, start: datetime, end: datetime, slot_length: timedelta
) -> set[datetime]:
    """Grid slots starting in [start, end) that fit wholly inside one of the mentor's windows."""
    # A window that began on the mentor's previous date can still be running at ``start``.
    first_day = local_date(start, mentor.zone) - timedelta(days=1)
    last_day = local_date(end, mentor.zone)
    starts: set[datetime] = set()
    windows = working_windows(mentor.weekly, mentor.zone, first_day, last_day)
    for window_start, window_end in windows:
        slot = _grid_ceiling(max(window_start, start), slot_length)
        while slot < end and slot + slot_length <= window_end:
            starts.add(slot)
            slot += slot_length
    return starts


def slot_states(
    mentors: Sequence[MentorHours],
    commitments: Commitments,
    start: datetime,
    end: datetime,
    slot_length: timedelta,
    max_per_day: int,
) -> list[SlotState]:
    """Every slot starting in [start, end) during which some mentor works, in time order.

    A slot no mentor works is left out entirely; one where every working mentor is
    teaching or capped is kept, as FULL.
    """
    working: defaultdict[datetime, list[MentorHours]] = defaultdict(list)
    for mentor in mentors:
        for slot_start in working_slot_starts(mentor, start, end, slot_length):
            working[slot_start].append(mentor)
    return [
        SlotState(
            start_utc=slot_start,
            end_utc=slot_start + slot_length,
            eligible_mentor_ids=tuple(
                sorted(
                    m.mentor_id
                    for m in on_duty
                    if is_eligible(m.mentor_id, m.zone, slot_start, commitments, max_per_day)
                )
            ),
        )
        for slot_start, on_duty in sorted(working.items())
    ]


def nearest_available(
    states: Sequence[SlotState], requested: datetime, limit: int
) -> list[SlotState]:
    """Up to ``limit`` available slots nearest in time to ``requested``; ties go to the earlier."""
    candidates = [
        s for s in states if s.status is SlotStatus.AVAILABLE and s.start_utc != requested
    ]
    candidates.sort(key=lambda s: (abs(s.start_utc - requested), s.start_utc))
    return candidates[:limit]


def render_slot(state: SlotState, zone: ZoneInfo) -> SlotView:
    return SlotView(
        start_utc=state.start_utc,
        end_utc=state.end_utc,
        status=state.status,
        local=render_local(state.start_utc, state.end_utc, zone),
    )
