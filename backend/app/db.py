"""Database engines, session factories and the UTC column type.

SQLite allows one writer at a time. Booking writes open with BEGIN IMMEDIATE, which takes
the write lock before the first read, so a second booking queues behind the first instead
of reading the same "one seat left" and failing later. Reads use a plain BEGIN and, under
WAL, never wait for a writer. The two modes need two engines on the same file, so the
database must be a file: two ``:memory:`` engines would be two separate databases.
"""

import sqlite3
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from sqlalchemy import DateTime, Dialect, Engine, create_engine, event
from sqlalchemy.engine import make_url
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.types import TypeDecorator

DEFAULT_BUSY_TIMEOUT_MS = 5000


class UTCDateTime(TypeDecorator[datetime]):
    """An instant, stored as UTC.

    SQLite has no time zone type and SQLAlchemy returns naive datetimes from it. Comparing
    those with aware ones raises or, worse, gives a wrong answer. This type refuses naive
    values on the way in and attaches UTC on the way out.
    """

    impl = DateTime
    cache_ok = True

    def process_bind_param(self, value: datetime | None, dialect: Dialect) -> datetime | None:
        if value is None:
            return None
        if value.utcoffset() is None:
            raise ValueError(f"naive datetime {value!r}: instants must carry a time zone")
        return value.astimezone(UTC).replace(tzinfo=None)

    def process_result_value(self, value: datetime | None, dialect: Dialect) -> datetime | None:
        if value is None:
            return None
        return value.replace(tzinfo=UTC)


class Database:
    """The read and write engines over one SQLite file, and a session factory for each."""

    def __init__(self, url: str, *, busy_timeout_ms: int = DEFAULT_BUSY_TIMEOUT_MS) -> None:
        database_path = make_url(url).database
        if database_path:
            Path(database_path).parent.mkdir(parents=True, exist_ok=True)
        self.read_engine = _sqlite_engine(url, "BEGIN", busy_timeout_ms)
        self.write_engine = _sqlite_engine(url, "BEGIN IMMEDIATE", busy_timeout_ms)
        self.read_session: sessionmaker[Session] = sessionmaker(
            self.read_engine, expire_on_commit=False
        )
        self.write_session: sessionmaker[Session] = sessionmaker(
            self.write_engine, expire_on_commit=False
        )

    def dispose(self) -> None:
        self.read_engine.dispose()
        self.write_engine.dispose()


def is_lock_timeout(exc: OperationalError) -> bool:
    """True when the write lock was not obtained within the busy timeout ("database is locked").

    The driver reports extended result codes; the low byte is the primary code.
    """
    code = getattr(exc.orig, "sqlite_errorcode", None)
    return code is not None and code & 0xFF == sqlite3.SQLITE_BUSY


def _sqlite_engine(url: str, begin_sql: str, busy_timeout_ms: int) -> Engine:
    """An engine on which SQLAlchemy, not the sqlite3 driver, emits ``begin_sql``.

    The recipe is from SQLAlchemy's SQLite dialect documentation, "Enabling Non-Legacy
    SQLite Transactional Modes".
    """
    engine = create_engine(url)

    @event.listens_for(engine, "connect")
    def _on_connect(dbapi_conn: Any, _record: Any) -> None:
        dbapi_conn.isolation_level = None  # stop the driver emitting its own BEGIN
        cursor = dbapi_conn.cursor()
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute(f"PRAGMA busy_timeout={int(busy_timeout_ms)}")
        cursor.close()

    @event.listens_for(engine, "begin")
    def _on_begin(conn: Any) -> None:
        conn.exec_driver_sql(begin_sql)

    return engine
