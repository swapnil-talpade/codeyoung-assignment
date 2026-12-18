"""Request and response bodies: the wire contract.

Fields ending ``_utc`` are instants written as ``2027-03-16T21:00:00Z``. Fields ending
``_local`` are strings built by ``app.domain.timeutils`` with ``isoformat()``, so a zero
offset stays ``+00:00`` instead of becoming ``Z``.
"""

import datetime as dt
import unicodedata
from typing import Annotated, Any, Literal

from pydantic import (
    AfterValidator,
    AwareDatetime,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    EmailStr,
    Field,
    PlainSerializer,
    StringConstraints,
)
from pydantic_core import PydanticCustomError

from app.domain.slots import SlotStatus, SlotView
from app.domain.timeutils import format_utc, is_known_zone, load_zone, render_local


def _known_zone(name: str) -> str:
    if not is_known_zone(name):
        raise PydanticCustomError(
            "time_zone",
            "Unknown time zone '{name}'. Use an IANA name such as America/New_York.",
            {"name": name},
        )
    return name


def _to_utc(value: dt.datetime) -> dt.datetime:
    try:
        return value.astimezone(dt.UTC)
    except OverflowError:
        # The first or last day a datetime can hold, pushed past the edge by its offset.
        raise PydanticCustomError("instant_out_of_range", "That date is out of range.") from None


def _strip(value: object) -> object:
    return value.strip() if isinstance(value, str) else value


# Control characters, and the two Unicode characters that also end a line.
_NOT_TEXT = frozenset({"Cc", "Zl", "Zp"})


def _on_one_line(value: object) -> object:
    """Turns each run of whitespace, line breaks and control characters into one space.

    Names are written into the messages for the parent and the mentor, and into the
    server log. With a line break in it, a name could add a line that reads as part of
    the message, such as a second "Class link:". Cleaned here, a name is one line of
    text wherever it is used, and no form has to explain a rule about characters.
    """
    if not isinstance(value, str):
        return value  # left for the string check to refuse
    spaced = "".join(" " if unicodedata.category(char) in _NOT_TEXT else char for char in value)
    return " ".join(spaced.split())


TimeZoneName = Annotated[
    str, AfterValidator(_known_zone), Field(examples=["America/New_York", "Europe/London"])
]
UtcInstantIn = Annotated[AwareDatetime, AfterValidator(_to_utc)]
UtcInstantOut = Annotated[dt.datetime, PlainSerializer(format_utc, return_type=str)]
PersonName = Annotated[
    str, BeforeValidator(_on_one_line), StringConstraints(min_length=1, max_length=80)
]
Email = Annotated[EmailStr, BeforeValidator(_strip), AfterValidator(str.lower)]
DisplayStatus = Literal["CONFIRMED", "COMPLETED", "CANCELLED"]
# A date in a query. The bounds are far wider than any real request and well inside what
# a date can hold, so the date arithmetic behind a range can never overflow.
CalendarDate = Annotated[dt.date, Field(ge=dt.date(2000, 1, 1), le=dt.date(2100, 12, 31))]


# Requests


class ParentIn(BaseModel):
    name: PersonName
    email: Email
    timezone: TimeZoneName


class ChildIn(BaseModel):
    name: PersonName
    grade: int | None = Field(default=None, ge=1, le=12)


class BookingRequest(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "start_utc": "2027-03-16T21:00:00Z",
                    "parent": {
                        "name": "Dana Whitfield",
                        "email": "dana@example.com",
                        "timezone": "America/New_York",
                    },
                    "child": {"name": "Leo", "grade": 5},
                }
            ]
        }
    )

    start_utc: UtcInstantIn
    parent: ParentIn
    child: ChildIn


# Responses


class LocalTimesOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    timezone: str
    start_local: str
    end_local: str
    tz_abbr: str
    end_tz_abbr: str
    utc_offset: str

    @classmethod
    def render(cls, start_utc: dt.datetime, end_utc: dt.datetime, timezone: str) -> "LocalTimesOut":
        """A class as a clock in ``timezone``, a zone name stored with a booking, shows it."""
        return cls.model_validate(render_local(start_utc, end_utc, load_zone(timezone)))


class SlotOut(BaseModel):
    start_utc: UtcInstantOut
    end_utc: UtcInstantOut
    start_local: str
    end_local: str
    tz_abbr: str
    end_tz_abbr: str
    utc_offset: str
    status: SlotStatus

    @classmethod
    def from_view(cls, view: SlotView) -> "SlotOut":
        return cls(
            start_utc=view.start_utc,
            end_utc=view.end_utc,
            start_local=view.local.start_local,
            end_local=view.local.end_local,
            tz_abbr=view.local.tz_abbr,
            end_tz_abbr=view.local.end_tz_abbr,
            utc_offset=view.local.utc_offset,
            status=view.status,
        )


class SlotDayOut(BaseModel):
    date: dt.date
    available_count: int
    slots: list[SlotOut]


class SlotsOut(BaseModel):
    model_config = ConfigDict(validate_by_name=True)

    timezone: str
    from_: dt.date = Field(alias="from")
    to: dt.date
    days: list[SlotDayOut]


class ParentOut(BaseModel):
    name: str
    email: str


class ChildOut(BaseModel):
    name: str
    grade: int | None


class MentorPublicOut(BaseModel):
    name: str
    bio: str


class BookingOut(BaseModel):
    id: str
    status: DisplayStatus
    start_utc: UtcInstantOut
    end_utc: UtcInstantOut
    class_link: str
    parent: ParentOut
    child: ChildOut
    mentor: MentorPublicOut
    parent_time: LocalTimesOut
    mentor_time: LocalTimesOut
    created_at_utc: UtcInstantOut


class MentorOut(BaseModel):
    id: int
    name: str
    timezone: str


class MentorsOut(BaseModel):
    mentors: list[MentorOut]


class ParentNameOut(BaseModel):
    name: str


class MentorClassOut(BaseModel):
    """A class as its mentor sees it.

    The mentor schedule has no login, so this carries nothing that opens the parent's
    confirmation page: no booking id, and a class link that does not contain it.
    """

    status: DisplayStatus
    start_utc: UtcInstantOut
    end_utc: UtcInstantOut
    mentor_time: LocalTimesOut
    parent_time: LocalTimesOut
    parent: ParentNameOut
    child: ChildOut
    class_link: str


class MentorDayOut(BaseModel):
    date: dt.date
    booked_count: int
    is_full: bool
    bookings: list[MentorClassOut]


class MentorScheduleOut(BaseModel):
    model_config = ConfigDict(validate_by_name=True)

    mentor: MentorOut
    from_: dt.date = Field(alias="from")
    to: dt.date
    max_classes_per_day: int
    days: list[MentorDayOut]


class HealthOut(BaseModel):
    status: Literal["ok"]


class ErrorBody(BaseModel):
    code: str
    message: str
    details: dict[str, Any] = Field(default_factory=dict)


class ErrorOut(BaseModel):
    error: ErrorBody
