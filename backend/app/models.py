"""ORM models. The partial unique indexes on bookings carry the booking invariants."""

from __future__ import annotations

from datetime import date, datetime, time
from enum import StrEnum

from sqlalchemy import CheckConstraint, Enum, ForeignKey, Index, String, text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

from app.db import UTCDateTime


class Base(DeclarativeBase):
    pass


class BookingStatus(StrEnum):
    CONFIRMED = "CONFIRMED"
    CANCELLED = "CANCELLED"


COMPLETED = "COMPLETED"
"""Reported for a confirmed booking whose end has passed. Derived when read, never stored."""


class Mentor(Base):
    __tablename__ = "mentors"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(254), unique=True)
    timezone: Mapped[str] = mapped_column(String(64))  # IANA name
    bio: Mapped[str] = mapped_column(String(500))
    active: Mapped[bool] = mapped_column(default=True)

    rules: Mapped[list[AvailabilityRule]] = relationship(
        back_populates="mentor", cascade="all, delete-orphan", passive_deletes=True
    )


class AvailabilityRule(Base):
    """A weekly working window on the mentor's own wall clock.

    ``weekday`` (0 is Monday) is the weekday on which the window starts, on the mentor's
    calendar. An ``end_time`` at or before ``start_time`` means the window ends the next day.
    """

    __tablename__ = "availability_rules"
    __table_args__ = (CheckConstraint("weekday BETWEEN 0 AND 6", name="ck_rule_weekday"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    mentor_id: Mapped[int] = mapped_column(ForeignKey("mentors.id", ondelete="CASCADE"))
    weekday: Mapped[int]
    start_time: Mapped[time]
    end_time: Mapped[time]

    mentor: Mapped[Mentor] = relationship(back_populates="rules")


class Parent(Base):
    """An email address, which is all that identifies a parent without a login.

    The name and time zone they give are kept on each booking, not here.
    """

    __tablename__ = "parents"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True)  # trimmed and lower-cased
    created_at: Mapped[datetime] = mapped_column(UTCDateTime)


class Booking(Base):
    __tablename__ = "bookings"
    __table_args__ = (
        # A mentor cannot hold two confirmed classes at the same instant. Equal start
        # times are enough because every class has one length on one grid.
        Index(
            "uq_booking_mentor_slot",
            "mentor_id",
            "start_utc",
            unique=True,
            sqlite_where=text("status = 'CONFIRMED'"),
        ),
        # "At most two a day" cannot be a unique constraint; "seat 1 and seat 2 can each
        # be taken once" can. A third confirmed class that day has no seat left.
        Index(
            "uq_booking_mentor_day_seat",
            "mentor_id",
            "mentor_local_date",
            "capacity_seq",
            unique=True,
            sqlite_where=text("status = 'CONFIRMED'"),
        ),
        CheckConstraint("capacity_seq IN (1, 2)", name="ck_booking_capacity_seq"),
        CheckConstraint(
            "child_grade IS NULL OR child_grade BETWEEN 1 AND 12", name="ck_booking_grade"
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    public_id: Mapped[str] = mapped_column(String(32), unique=True)  # the only id in URLs
    parent_id: Mapped[int] = mapped_column(ForeignKey("parents.id"))
    mentor_id: Mapped[int] = mapped_column(ForeignKey("mentors.id"))
    # The name the parent gave for this booking. Emails are not verified, so a later
    # booking under the same email must not be able to change what this one says.
    parent_name: Mapped[str] = mapped_column(String(80))
    child_name: Mapped[str] = mapped_column(String(80))
    child_grade: Mapped[int | None]
    start_utc: Mapped[datetime] = mapped_column(UTCDateTime)
    end_utc: Mapped[datetime] = mapped_column(UTCDateTime)
    parent_timezone: Mapped[str] = mapped_column(String(64))
    mentor_timezone: Mapped[str] = mapped_column(String(64))
    # The mentor's calendar date at class start, stored so the cap can be a plain index.
    mentor_local_date: Mapped[date]
    capacity_seq: Mapped[int]
    status: Mapped[BookingStatus] = mapped_column(
        Enum(BookingStatus, native_enum=False, create_constraint=True, length=16)
    )
    class_link: Mapped[str] = mapped_column(String(255))
    # Unique without a status filter: a key names one request for ever.
    idempotency_key: Mapped[str] = mapped_column(String(128), unique=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime)
    cancelled_at: Mapped[datetime | None] = mapped_column(UTCDateTime)

    parent: Mapped[Parent] = relationship()
    mentor: Mapped[Mentor] = relationship()

    def status_at(self, now: datetime) -> str:
        """The status a reader sees: a confirmed class that has ended is COMPLETED."""
        if self.status == BookingStatus.CONFIRMED and self.end_utc <= now:
            return COMPLETED
        return self.status.value
