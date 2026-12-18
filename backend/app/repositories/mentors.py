from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.models import Mentor


def list_active(session: Session) -> list[Mentor]:
    return list(session.scalars(select(Mentor).where(Mentor.active.is_(True)).order_by(Mentor.id)))


def list_active_with_hours(session: Session) -> list[Mentor]:
    query = (
        select(Mentor)
        .where(Mentor.active.is_(True))
        .options(selectinload(Mentor.rules))
        .order_by(Mentor.id)
    )
    return list(session.scalars(query))


# The largest integer SQLite stores. A larger one cannot even be put in a query.
_MAX_ID = 2**63 - 1


def get(session: Session, mentor_id: int) -> Mentor | None:
    if not 0 < mentor_id <= _MAX_ID:
        return None  # no row can have this id
    return session.get(Mentor, mentor_id)


def count(session: Session) -> int:
    return session.scalar(select(func.count()).select_from(Mentor)) or 0


def add_all(session: Session, mentors: list[Mentor]) -> None:
    session.add_all(mentors)
