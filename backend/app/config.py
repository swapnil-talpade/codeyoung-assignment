"""Settings, read from environment variables with defaults in code."""

from datetime import timedelta
from pathlib import Path
from typing import Annotated

from pydantic import AwareDatetime, Field, field_validator
from pydantic_settings import BaseSettings, NoDecode

DEFAULT_DATABASE_PATH = Path(__file__).resolve().parent.parent / "data" / "bookings.db"


class Settings(BaseSettings):
    database_url: str = f"sqlite:///{DEFAULT_DATABASE_PATH}"
    slot_minutes: int = Field(default=60, gt=0)
    min_notice_minutes: int = Field(default=120, ge=0)
    horizon_days: int = Field(default=14, gt=0)
    # The bookings.capacity_seq CHECK constraint allows seats 1 and 2 only, so this
    # cannot go above 2 without changing that constraint too.
    max_classes_per_day: int = Field(default=2, ge=1, le=2)
    # When set, the clock starts at this instant and runs on from there, so a reviewer
    # can see the app as it will be in the week of a clock change.
    demo_now: AwareDatetime | None = None
    class_link_base: str = "https://meet.codeyoung.example/trial"
    # Comma-separated in the environment, for example
    # CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
    cors_origins: Annotated[list[str], NoDecode] = ["http://localhost:5173"]

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _split_origins(cls, value: object) -> object:
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value

    @property
    def slot_length(self) -> timedelta:
        return timedelta(minutes=self.slot_minutes)

    @property
    def min_notice(self) -> timedelta:
        return timedelta(minutes=self.min_notice_minutes)

    @property
    def horizon(self) -> timedelta:
        return timedelta(days=self.horizon_days)
