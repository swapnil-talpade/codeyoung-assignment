"""The composition root: builds settings, clock, database and services, and the FastAPI app.

Run with ``uvicorn app.main:app``. Tests call ``create_app`` with their own settings, a
fixed clock and a temporary database.
"""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import seed
from app.api import bookings, health, mentors, slots
from app.api.deps import Services
from app.api.errors import register_error_handlers
from app.config import Settings
from app.db import Database
from app.domain.clock import Clock, OffsetClock, SystemClock
from app.services.availability import AvailabilityService
from app.services.booking import BookingService
from app.services.mentor_schedule import MentorScheduleService


def build_services(settings: Settings, clock: Clock, database: Database) -> Services:
    availability = AvailabilityService(database, clock, settings)
    return Services(
        availability=availability,
        bookings=BookingService(database, clock, settings, availability),
        mentor_schedule=MentorScheduleService(database, clock, settings),
    )


def create_app(
    settings: Settings | None = None,
    clock: Clock | None = None,
    database: Database | None = None,
) -> FastAPI:
    settings = settings or Settings()
    if clock is None:
        clock = OffsetClock(settings.demo_now) if settings.demo_now else SystemClock()
    db = database or Database(settings.database_url)

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        seed.prepare(db)
        yield
        db.dispose()

    _show_app_logs()
    app = FastAPI(
        title="Trial class booking API",
        summary="Book a one-hour trial class with an India-based mentor, in your own time zone.",
        version="1.0.0",
        lifespan=lifespan,
    )
    app.state.services = build_services(settings, clock, db)
    register_error_handlers(app)
    # Added last, which makes it the outermost layer: every response passes through it,
    # error responses included.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type", "Idempotency-Key"],
    )
    for module in (slots, bookings, mentors, health):
        app.include_router(module.router, prefix="/api")
    return app


def _show_app_logs() -> None:
    """Send the app's INFO messages, the logged notifications among them, to stderr.

    Uvicorn configures only its own loggers, so without this they would be dropped.
    """
    logger = logging.getLogger("app")
    if not logger.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(logging.Formatter("%(levelname)s:     %(name)s: %(message)s"))
        logger.addHandler(handler)
        logger.setLevel(logging.INFO)


app = create_app()
