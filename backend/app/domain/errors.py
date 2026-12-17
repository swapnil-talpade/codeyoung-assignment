"""Errors the booking rules can raise.

They carry no HTTP status. ``app.api.errors`` maps each one to a status, a code and a
message written for the parent.
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime
from enum import StrEnum
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from app.domain.slots import SlotView


class DomainError(Exception):
    pass


class InvalidInput(DomainError):
    """A request value that is well formed but breaks a rule that depends on settings."""

    def __init__(self, field: str, message: str) -> None:
        super().__init__(f"{field}: {message}")
        self.field = field
        self.message = message


class NotBookableReason(StrEnum):
    OFF_GRID = "off_grid"
    TOO_SOON = "too_soon"  # in the past or inside the minimum notice
    TOO_FAR = "too_far"  # beyond the booking horizon


class SlotNotBookable(DomainError):
    def __init__(self, reason: NotBookableReason) -> None:
        super().__init__(reason.value)
        self.reason = reason


class SlotUnavailable(DomainError):
    """No mentor can take the slot. Carries the nearest open slots, nearest first."""

    def __init__(self, requested_start_utc: datetime, alternatives: Sequence[SlotView]) -> None:
        super().__init__(requested_start_utc.isoformat())
        self.requested_start_utc = requested_start_utc
        self.alternatives = tuple(alternatives)


class AlreadyBooked(DomainError):
    """The email already has a confirmed class that has not ended."""


class IdempotencyKeyReused(DomainError):
    """The key was first used for a different slot or email."""


class BookingNotFound(DomainError):
    pass


class MentorNotFound(DomainError):
    pass


class Busy(DomainError):
    """The write lock was not obtained in time; the same request can be retried."""
