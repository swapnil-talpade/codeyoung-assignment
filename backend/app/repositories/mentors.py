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


def get(session: Session, mentor_id: int) -> Mentor | None:
    return session.get(Mentor, mentor_id)


def count(session: Session) -> int:
    return session.scalar(select(func.count()).select_from(Mentor)) or 0


def add_all(session: Session, mentors: list[Mentor]) -> None:
    session.add_all(mentors)
