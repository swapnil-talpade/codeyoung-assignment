"""Schema creation and seed data: ten India-based mentors in three shifts.

Run ``python -m app.seed`` to drop every table, recreate them and reseed. The app itself
seeds at startup only when the mentors table is empty.

Shifts are cut at India midnight, so every class in a shift starts on the same India date
and the daily cap never splits a shift. Each mentor works six days a week; days off are
staggered so every weekday has cover in every shift.
"""

import logging
from dataclasses import dataclass
from datetime import time

from sqlalchemy import inspect

from app.config import Settings
from app.db import Database
from app.models import AvailabilityRule, Base, Mentor
from app.repositories import mentors as mentors_repo

logger = logging.getLogger(__name__)

MENTOR_ZONE = "Asia/Kolkata"
MON, TUE, WED, THU, FRI, SAT, SUN = range(7)  # date.weekday() numbering

# India wall-clock hours. 18:30 to 00:30 ends the next day; its weekday is that of 18:30.
EVENING = (time(18, 30), time(0, 30))  # 13:00 to 19:00 UTC
NIGHT = (time(0, 30), time(5, 30))  # 19:00 to 00:00 UTC
EARLY_MORNING = (time(5, 30), time(10, 30))  # 00:00 to 05:00 UTC


@dataclass(frozen=True)
class SeedMentor:
    id: int
    name: str
    bio: str
    shift: tuple[time, time]
    day_off: int


SEED_MENTORS = (
    SeedMentor(1, "Priya Sharma", "Teaches Scratch and game design, ages 6 to 10.", EVENING, SUN),
    SeedMentor(2, "Arjun Mehta", "Teaches Python and maths puzzles, ages 9 to 14.", EVENING, WED),
    SeedMentor(3, "Kavya Nair", "Teaches web design and HTML, ages 10 to 15.", EVENING, FRI),
    SeedMentor(4, "Ananya Iyer", "Teaches Scratch and Python to ages 8 to 14.", NIGHT, SUN),
    SeedMentor(5, "Rohan Desai", "Teaches app building and logic, ages 8 to 13.", NIGHT, MON),
    SeedMentor(6, "Meera Pillai", "Teaches maths through coding, ages 7 to 12.", NIGHT, TUE),
    SeedMentor(7, "Vikram Rao", "Teaches Python and data projects, ages 11 to 16.", NIGHT, SAT),
    SeedMentor(8, "Sneha Kulkarni", "Teaches Scratch Junior, ages 5 to 8.", EARLY_MORNING, MON),
    SeedMentor(9, "Aditya Joshi", "Teaches JavaScript games, ages 10 to 15.", EARLY_MORNING, THU),
    SeedMentor(10, "Ishita Banerjee", "Teaches robotics, ages 9 to 14.", EARLY_MORNING, SAT),
)


def build_mentors() -> list[Mentor]:
    mentors = []
    for seed in SEED_MENTORS:
        start, end = seed.shift
        mentors.append(
            Mentor(
                id=seed.id,
                name=seed.name,
                email=seed.name.lower().replace(" ", ".") + "@codeyoung.example",
                timezone=MENTOR_ZONE,
                bio=seed.bio,
                active=True,
                rules=[
                    AvailabilityRule(weekday=weekday, start_time=start, end_time=end)
                    for weekday in range(7)
                    if weekday != seed.day_off
                ],
            )
        )
    return mentors


def create_schema(database: Database) -> None:
    Base.metadata.create_all(database.write_engine)


def check_schema(database: Database) -> None:
    """Stops with instructions if the file was made by another version of the models.

    ``create_all`` adds missing tables but never alters one that exists, and there are no
    migrations, so such a file would otherwise fail on its first query or insert.
    """
    with database.read_engine.connect() as connection:
        inspector = inspect(connection)
        for table in Base.metadata.sorted_tables:
            in_file = {column["name"] for column in inspector.get_columns(table.name)}
            if in_file != {column.name for column in table.columns}:
                raise RuntimeError(
                    f"The database was made by another version of this app: the columns of "
                    f"table {table.name!r} are not the ones it expects. Recreate the "
                    f"database with `uv run python -m app.seed`, which deletes all bookings."
                )


def seed_if_empty(database: Database) -> bool:
    """Seed the mentors unless there are some already. Returns whether it seeded."""
    with database.write_session.begin() as session:
        if mentors_repo.count(session) > 0:
            return False
        mentors_repo.add_all(session, build_mentors())
    return True


def prepare(database: Database) -> None:
    """What the app does at startup: create missing tables, refuse a file made by another
    version of the models, and seed an empty database."""
    create_schema(database)
    check_schema(database)
    if seed_if_empty(database):
        logger.info("Seeded %d mentors", len(SEED_MENTORS))


def reset(database: Database) -> None:
    """Drop every table, recreate them and seed. Deletes all bookings."""
    Base.metadata.drop_all(database.write_engine)
    create_schema(database)
    seed_if_empty(database)


def main() -> None:
    settings = Settings()
    database = Database(settings.database_url)
    try:
        reset(database)
    finally:
        database.dispose()
    print(f"Reset {settings.database_url} and seeded {len(SEED_MENTORS)} mentors.")


if __name__ == "__main__":
    main()
