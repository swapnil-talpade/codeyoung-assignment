"""Which mentors can take a slot, which one gets it, and which daily seat the class uses."""

from collections import defaultdict
from collections.abc import Collection, Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date, datetime
from zoneinfo import ZoneInfo


def capacity_date(start_utc: datetime, mentor_zone: ZoneInfo) -> date:
    """The day a class counts against for the daily cap: the mentor's date at class start.

    The only place this date is worked out. Eligibility calls it for the slot being
    considered, and a new booking stores the result as mentor_local_date, which the unique
    index and the mentor's schedule then read. Making the cap follow a working day that
    rolls over at another hour would be a change here only.
    """
    return start_utc.astimezone(mentor_zone).date()


@dataclass(frozen=True)
class ConfirmedClass:
    mentor_id: int
    start_utc: datetime
    capacity_date: date
    seat: int


class Commitments:
    """Confirmed classes, indexed the two ways eligibility asks about them."""

    def __init__(self, classes: Iterable[ConfirmedClass]) -> None:
        self._teaching: set[tuple[int, datetime]] = set()
        self._seats: defaultdict[tuple[int, date], set[int]] = defaultdict(set)
        for c in classes:
            self._teaching.add((c.mentor_id, c.start_utc))
            self._seats[(c.mentor_id, c.capacity_date)].add(c.seat)

    def is_teaching(self, mentor_id: int, start_utc: datetime) -> bool:
        return (mentor_id, start_utc) in self._teaching

    def seats_taken(self, mentor_id: int, day: date) -> frozenset[int]:
        return frozenset(self._seats.get((mentor_id, day), ()))


def is_eligible(
    mentor_id: int,
    mentor_zone: ZoneInfo,
    slot_start: datetime,
    commitments: Commitments,
    max_per_day: int,
) -> bool:
    """For a mentor who works during the slot: free at that instant and under the day's cap."""
    if commitments.is_teaching(mentor_id, slot_start):
        return False
    day = capacity_date(slot_start, mentor_zone)
    return len(commitments.seats_taken(mentor_id, day)) < max_per_day


@dataclass(frozen=True)
class Candidate:
    mentor_id: int
    classes_that_day: int
    upcoming_classes: int


def choose_mentor(candidates: Sequence[Candidate]) -> Candidate:
    """Fewest classes that day, then fewest upcoming classes, then lowest id.

    Spreading classes keeps the most mentors under the cap, so a slot stays open as long as
    any one of them can take it. The id makes the choice deterministic.
    """
    if not candidates:
        raise ValueError("no candidates to choose from")
    return min(candidates, key=lambda c: (c.classes_that_day, c.upcoming_classes, c.mentor_id))


def free_seat(taken: Collection[int], max_per_day: int) -> int:
    """The lowest seat number the mentor has free that day.

    A cancelled class frees its seat, so seat 1 can be free while seat 2 is taken.
    """
    for seat in range(1, max_per_day + 1):
        if seat not in taken:
            return seat
    raise ValueError("the mentor has no free seat that day")


@dataclass(frozen=True)
class Assignment:
    mentor_id: int
    capacity_date: date
    seat: int


def assign(
    slot_start: datetime,
    eligible_zones: Mapping[int, ZoneInfo],
    commitments: Commitments,
    upcoming_counts: Mapping[int, int],
    max_per_day: int,
) -> Assignment:
    """Choose among the eligible mentors (id to zone) and pick the seat the class takes."""
    days = {
        mentor_id: capacity_date(slot_start, zone) for mentor_id, zone in eligible_zones.items()
    }
    chosen = choose_mentor(
        [
            Candidate(
                mentor_id=mentor_id,
                classes_that_day=len(commitments.seats_taken(mentor_id, day)),
                upcoming_classes=upcoming_counts.get(mentor_id, 0),
            )
            for mentor_id, day in days.items()
        ]
    )
    day = days[chosen.mentor_id]
    seat = free_seat(commitments.seats_taken(chosen.mentor_id, day), max_per_day)
    return Assignment(mentor_id=chosen.mentor_id, capacity_date=day, seat=seat)
