"""Shared fixtures. The machine's time zone is set in ``tests/__init__.py``."""

from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import seed
from app.config import Settings
from app.db import Database
from app.main import create_app
from tests.support import NOW, FixedClock


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return Settings(database_url=f"sqlite:///{tmp_path / 'test.db'}")


@pytest.fixture
def clock() -> FixedClock:
    return FixedClock(NOW)


@pytest.fixture
def database(settings: Settings) -> Iterator[Database]:
    """An empty schema in a temporary file. Tests that want their own mentors start here."""
    db = Database(settings.database_url)
    seed.create_schema(db)
    yield db
    db.dispose()


@pytest.fixture
def seeded_database(database: Database) -> Database:
    seed.seed_if_empty(database)
    return database


@pytest.fixture
def app(settings: Settings, clock: FixedClock, seeded_database: Database) -> FastAPI:
    return create_app(settings, clock, seeded_database)


@pytest.fixture
def client(app: FastAPI) -> Iterator[TestClient]:
    with TestClient(app) as test_client:
        yield test_client
