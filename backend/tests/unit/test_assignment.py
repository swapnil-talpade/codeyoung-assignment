"""Eligibility, the choice of mentor, seats, and the day the cap counts on."""

from datetime import date
from zoneinfo import ZoneInfo

import pytest

from app.domain.assignment import (
    Candidate,
    Commitments,
    ConfirmedClass,
    assign,
    capacity_date,
    choose_mentor,
    free_seat,
    is_eligible,
)
from app.domain.timeutils import render_local
from tests.support import utc

KOLKATA = ZoneInfo("Asia/Kolkata")
NEW_YORK = ZoneInfo("America/New_York")
LONDON = ZoneInfo("Europe/London")
TUESDAY_16 = date(2027, 3, 16)
WEDNESDAY_17 = date(2027, 3, 17)


# Case 9: the cap's day boundary.
def test_cap_day_turns_over_at_india_midnight() -> None:
    at_18 = utc(2027, 3, 16, 18)  # 11:30 PM Tuesday in India
    at_19 = utc(2027, 3, 16, 19)  # 12:30 AM Wednesday in India
    assert capacity_date(at_18, KOLKATA) == TUESDAY_16
    assert capacity_date(at_19, KOLKATA) == WEDNESDAY_17

    hour = at_19 - at_18
    assert render_local(at_18, at_19, KOLKATA).start_local == "2027-03-16T23:30:00+05:30"
    assert render_local(at_19, at_19 + hour, KOLKATA).start_local == "2027-03-17T00:30:00+05:30"
    # The same afternoon for the parents.
    assert render_local(at_18, at_19, NEW_YORK).start_local == "2027-03-16T14:00:00-04:00"
    assert render_local(at_19, at_19 + hour, NEW_YORK).start_local == "2027-03-16T15:00:00-04:00"
    assert render_local(at_18, at_19, LONDON).start_local == "2027-03-16T18:00:00+00:00"
    assert render_local(at_19, at_19 + hour, LONDON).start_local == "2027-03-16T19:00:00+00:00"


def test_capped_on_one_india_date_is_still_free_on_the_next() -> None:
    commitments = Commitments(
        [
            ConfirmedClass(1, utc(2027, 3, 16, 16), TUESDAY_16, 1),
            ConfirmedClass(1, utc(2027, 3, 16, 17), TUESDAY_16, 2),
        ]
    )
    assert not is_eligible(1, KOLKATA, utc(2027, 3, 16, 18), commitments, max_per_day=2)
    assert is_eligible(1, KOLKATA, utc(2027, 3, 16, 19), commitments, max_per_day=2)


def test_a_mentor_teaching_at_that_instant_is_not_eligible() -> None:
    commitments = Commitments([ConfirmedClass(1, utc(2027, 3, 16, 21), WEDNESDAY_17, 1)])
    assert not is_eligible(1, KOLKATA, utc(2027, 3, 16, 21), commitments, max_per_day=2)
    assert is_eligible(1, KOLKATA, utc(2027, 3, 16, 22), commitments, max_per_day=2)
    assert is_eligible(2, KOLKATA, utc(2027, 3, 16, 21), commitments, max_per_day=2)


def test_fewest_classes_that_day_wins_over_fewest_upcoming() -> None:
    chosen = choose_mentor(
        [
            Candidate(mentor_id=1, classes_that_day=1, upcoming_classes=0),
            Candidate(mentor_id=2, classes_that_day=0, upcoming_classes=9),
        ]
    )
    assert chosen.mentor_id == 2


def test_fewest_upcoming_breaks_a_tie_on_the_day() -> None:
    chosen = choose_mentor(
        [
            Candidate(mentor_id=1, classes_that_day=1, upcoming_classes=4),
            Candidate(mentor_id=2, classes_that_day=1, upcoming_classes=3),
        ]
    )
    assert chosen.mentor_id == 2


def test_lowest_id_breaks_a_full_tie() -> None:
    chosen = choose_mentor(
        [
            Candidate(mentor_id=7, classes_that_day=0, upcoming_classes=2),
            Candidate(mentor_id=4, classes_that_day=0, upcoming_classes=2),
            Candidate(mentor_id=5, classes_that_day=0, upcoming_classes=2),
        ]
    )
    assert chosen.mentor_id == 4


def test_choose_mentor_needs_a_candidate() -> None:
    with pytest.raises(ValueError):
        choose_mentor([])


@pytest.mark.parametrize(
    ("taken", "seat"),
    [(set(), 1), ({1}, 2), ({2}, 1)],  # {2}: seat 1 was freed by a cancellation
)
def test_free_seat(taken: set[int], seat: int) -> None:
    assert free_seat(taken, max_per_day=2) == seat


def test_no_free_seat_at_the_cap() -> None:
    with pytest.raises(ValueError):
        free_seat({1, 2}, max_per_day=2)


def test_assign_picks_the_least_loaded_and_its_free_seat() -> None:
    slot = utc(2027, 3, 16, 21)
    commitments = Commitments(
        [
            ConfirmedClass(4, utc(2027, 3, 16, 19), WEDNESDAY_17, 1),
            ConfirmedClass(5, utc(2027, 3, 16, 20), WEDNESDAY_17, 2),  # seat 1 was cancelled
        ]
    )
    assignment = assign(
        slot,
        {4: KOLKATA, 5: KOLKATA, 6: KOLKATA},
        commitments,
        upcoming_counts={6: 3},
        max_per_day=2,
    )
    # 4 and 5 each have one class on 17 March; 6 has none that day, so 6 wins despite
    # having more upcoming classes overall.
    assert (assignment.mentor_id, assignment.capacity_date, assignment.seat) == (
        6,
        WEDNESDAY_17,
        1,
    )

    without_six = assign(slot, {4: KOLKATA, 5: KOLKATA}, commitments, {}, max_per_day=2)
    assert (without_six.mentor_id, without_six.seat) == (4, 2)
