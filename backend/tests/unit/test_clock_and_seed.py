"""The DEMO_NOW clock, the shape of the seed data, and the startup check of the database."""

from datetime import timedelta

import pytest

from app import seed
from app.db import Database
from app.domain.clock import OffsetClock
from app.seed import EARLY_MORNING, EVENING, NIGHT, SEED_MENTORS, build_mentors
from tests.support import FixedClock, utc


def test_offset_clock_starts_at_the_demo_instant_and_then_runs() -> None:
    real = FixedClock(utc(2026, 12, 17, 9))
    clock = OffsetClock(utc(2027, 3, 10, 12), base=real)
    assert clock.now() == utc(2027, 3, 10, 12)
    real.advance(timedelta(minutes=5))
    assert clock.now() == utc(2027, 3, 10, 12, 5)


def test_seed_has_ten_mentors_in_three_shifts() -> None:
    shifts = {m.id: m.shift for m in SEED_MENTORS}
    assert sorted(shifts) == list(range(1, 11))
    assert [i for i, s in shifts.items() if s == EVENING] == [1, 2, 3]
    assert [i for i, s in shifts.items() if s == NIGHT] == [4, 5, 6, 7]
    assert [i for i, s in shifts.items() if s == EARLY_MORNING] == [8, 9, 10]
    names = {m.id: m.name for m in SEED_MENTORS}
    assert names[4] == "Ananya Iyer"
    assert any(names[i].startswith("Rohan ") for i in (5, 6, 7))


def test_every_weekday_has_cover_in_every_shift() -> None:
    mentors = build_mentors()
    for shift in (EVENING, NIGHT, EARLY_MORNING):
        for weekday in range(7):
            on_duty = [
                m
                for m in mentors
                for r in m.rules
                if (r.start_time, r.end_time) == shift and r.weekday == weekday
            ]
            assert on_duty, f"no cover for shift {shift} on weekday {weekday}"


def test_each_mentor_works_six_days() -> None:
    for mentor in build_mentors():
        assert len({r.weekday for r in mentor.rules}) == 6
        assert mentor.email.endswith("@codeyoung.example")
        assert mentor.timezone == "Asia/Kolkata"


@pytest.mark.parametrize(
    "change",
    [
        "ALTER TABLE bookings DROP COLUMN parent_name",  # made before the column was added
        "ALTER TABLE parents ADD COLUMN name VARCHAR(80)",  # made before one was removed
    ],
)
def test_a_database_from_another_version_stops_startup_with_instructions(
    database: Database, change: str
) -> None:
    seed.prepare(database)
    # create_all leaves a table that exists as it is, so the difference would stay.
    with database.write_engine.begin() as connection:
        connection.exec_driver_sql(change)
    with pytest.raises(RuntimeError, match="python -m app.seed"):
        seed.prepare(database)

    seed.reset(database)
    seed.prepare(database)  # the recreated file is accepted
