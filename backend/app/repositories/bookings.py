from datetime import date, datetime

from sqlalchemy import exists, func, select
from sqlalchemy.orm import Session, joinedload

from app.models import Booking, BookingStatus


def get_by_public_id(session: Session, public_id: str) -> Booking | None:
    query = (
        select(Booking)
        .where(Booking.public_id == public_id)
        .options(joinedload(Booking.parent), joinedload(Booking.mentor))
    )
    return session.scalar(query)


def get_by_idempotency_key(session: Session, key: str) -> Booking | None:
    query = (
        select(Booking)
        .where(Booking.idempotency_key == key)
        .options(joinedload(Booking.parent), joinedload(Booking.mentor))
    )
    return session.scalar(query)


def confirmed_on_capacity_dates(session: Session, first: date, last: date) -> list[Booking]:
    """Confirmed bookings whose mentor-local date is between ``first`` and ``last``."""
    query = select(Booking).where(
        Booking.status == BookingStatus.CONFIRMED,
        Booking.mentor_local_date.between(first, last),
    )
    return list(session.scalars(query))


def parent_has_unfinished(session: Session, parent_id: int, now: datetime) -> bool:
    """Whether the parent has a confirmed booking that has not ended at ``now``."""
    query = select(
        exists().where(
            Booking.parent_id == parent_id,
            Booking.status == BookingStatus.CONFIRMED,
            Booking.end_utc > now,
        )
    )
    return bool(session.scalar(query))


def unfinished_count_by_mentor(session: Session, now: datetime) -> dict[int, int]:
    """Confirmed bookings that have not ended at ``now``, counted per mentor."""
    query = (
        select(Booking.mentor_id, func.count())
        .where(Booking.status == BookingStatus.CONFIRMED, Booking.end_utc > now)
        .group_by(Booking.mentor_id)
    )
    return {mentor_id: count for mentor_id, count in session.execute(query)}


def confirmed_for_mentor_on_capacity_dates(
    session: Session, mentor_id: int, first: date, last: date
) -> list[Booking]:
    """A mentor's confirmed bookings on mentor-local dates ``first`` to ``last``, in time order."""
    query = (
        select(Booking)
        .where(
            Booking.mentor_id == mentor_id,
            Booking.status == BookingStatus.CONFIRMED,
            Booking.mentor_local_date.between(first, last),
        )
        .options(joinedload(Booking.parent))
        .order_by(Booking.start_utc)
    )
    return list(session.scalars(query))


def add(session: Session, booking: Booking) -> None:
    session.add(booking)
