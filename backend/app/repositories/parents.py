from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Parent


def get_by_email(session: Session, email: str) -> Parent | None:
    return session.scalar(select(Parent).where(Parent.email == email))


def add(session: Session, parent: Parent) -> None:
    session.add(parent)
