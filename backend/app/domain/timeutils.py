"""Time zone helpers.

Instants are aware UTC datetimes and all arithmetic happens on them. Wall-clock values
appear only at the edges: a mentor's weekly hours going in, and local renderings coming
out. Only ``utcoffset()`` and ``tzname()`` are asked of a zone; nothing branches on
``dst()``, which builds of the tz database report differently (Dublin's negative DST).
"""

from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from functools import cache
from zoneinfo import ZoneInfo, available_timezones

from app.domain.errors import InvalidInput

MIDNIGHT = time(0, 0)


@cache
def _zone_names() -> frozenset[str]:
    return frozenset(available_timezones())


def is_known_zone(name: str) -> bool:
    """True for a zone name in the pinned tz database.

    Checked against the list of zones rather than by trying to load the name, which would
    also accept directories, data files and paths.
    """
    return name in _zone_names()


def load_zone(name: str) -> ZoneInfo:
    if not is_known_zone(name):
        raise ValueError(f"unknown time zone {name!r}")
    return ZoneInfo(name)


def wall_clock_to_utc(day: date, wall: time, zone: ZoneInfo) -> datetime:
    """The instant at which a clock in ``zone`` shows ``wall`` on ``day``.

    This is the only place a wall-clock reading becomes an instant. Python accepts local
    times that a clock change skips or repeats, so the outcome is fixed here, the way
    RFC 5545 (iCalendar) fixes it:

    - a time skipped when clocks go forward is read with the offset in force before the
      change, so it lands as far past the change as it was past the jump: 2:30 AM on
      14 March 2027 in New York becomes 3:30 AM EDT;
    - a time that happens twice when clocks go back means its first occurrence: 1:30 AM
      on 7 November 2027 in New York is 1:30 AM EDT, not EST.

    Both are what ``fold=0`` gives, which ``datetime.combine`` uses.
    """
    return datetime.combine(day, wall, tzinfo=zone).astimezone(UTC)


def local_day_bounds(day: date, zone: ZoneInfo) -> tuple[datetime, datetime]:
    """The UTC span of a calendar day in ``zone``, from its midnight to the next one.

    A day can be 23 or 25 hours long, so the end is found from the next date, never by
    adding 24 hours.
    """
    return (
        wall_clock_to_utc(day, MIDNIGHT, zone),
        wall_clock_to_utc(day + timedelta(days=1), MIDNIGHT, zone),
    )


def local_date(instant: datetime, zone: ZoneInfo) -> date:
    return instant.astimezone(zone).date()


def resolve_date_range(
    first: date | None, last: date | None, *, today: date, default_days: int, max_days: int
) -> list[date]:
    """The calendar dates a request covers, in order, both ends included.

    ``first`` defaults to ``today`` and ``last`` to ``default_days`` dates in all. Raises
    ``InvalidInput`` for a backwards range or one longer than ``max_days``.
    """
    first = first or today
    last = last or first + timedelta(days=default_days - 1)
    if last < first:
        raise InvalidInput("to", "The last date must not be before the first date.")
    count = (last - first).days + 1
    if count > max_days:
        raise InvalidInput("to", f"The range may not be longer than {max_days} days.")
    return [first + timedelta(days=offset) for offset in range(count)]


def format_utc(instant: datetime) -> str:
    """The wire form of an instant: UTC, whole seconds, ending in Z."""
    return instant.astimezone(UTC).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def format_offset(offset: timedelta) -> str:
    """A UTC offset as -04:00, +05:30 or +00:00."""
    sign = "-" if offset < timedelta(0) else "+"
    hours, seconds = divmod(int(abs(offset).total_seconds()), 3600)
    return f"{sign}{hours:02d}:{seconds // 60:02d}"


@dataclass(frozen=True)
class LocalTimes:
    """A class's start and end as a clock in one zone shows them, ready to display."""

    timezone: str
    start_local: str  # ISO 8601 with a numeric offset, for example 2027-03-16T17:00:00-04:00
    end_local: str
    tz_abbr: str  # at the start
    end_tz_abbr: str  # at the end; differs from tz_abbr only across a clock change
    utc_offset: str  # at the start


def render_local(start_utc: datetime, end_utc: datetime, zone: ZoneInfo) -> LocalTimes:
    start = start_utc.astimezone(zone)
    end = end_utc.astimezone(zone)
    return LocalTimes(
        timezone=zone.key,
        # Built here rather than by Pydantic, which would write a zero offset as Z.
        start_local=start.isoformat(timespec="seconds"),
        end_local=end.isoformat(timespec="seconds"),
        tz_abbr=abbreviation(start),
        end_tz_abbr=abbreviation(end),
        utc_offset=format_offset(utc_offset(start)),
    )


def utc_offset(local: datetime) -> timedelta:
    offset = local.utcoffset()
    if offset is None:
        raise ValueError(f"naive datetime {local!r} has no UTC offset")
    return offset


def abbreviation(local: datetime) -> str:
    name = local.tzname()
    if name is None:
        raise ValueError(f"naive datetime {local!r} has no zone abbreviation")
    return name
