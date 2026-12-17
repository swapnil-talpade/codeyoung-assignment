"""The parent's and the mentor's messages, each in its reader's own zone."""

from zoneinfo import ZoneInfo

import pytest

from app.domain.timeutils import render_local
from app.schemas import BookingOut, ChildOut, LocalTimesOut, MentorPublicOut, ParentOut
from app.services.notifications import mentor_message, parent_message, place_name
from tests.support import utc


def _booking(start_hour: int, parent_zone: str, day: int = 16, grade: int | None = 5) -> BookingOut:
    start = utc(2027, 3, day, start_hour)
    end = utc(2027, 3, day, start_hour + 1)
    return BookingOut(
        id="bk_TestBooking0001",
        status="CONFIRMED",
        start_utc=start,
        end_utc=end,
        class_link="https://meet.codeyoung.example/trial/bk_TestBooking0001",
        parent=ParentOut(name="Dana Whitfield", email="dana@example.com"),
        child=ChildOut(name="Leo", grade=grade),
        mentor=MentorPublicOut(name="Ananya Iyer", bio="Teaches Scratch and Python."),
        parent_time=LocalTimesOut.model_validate(render_local(start, end, ZoneInfo(parent_zone))),
        mentor_time=LocalTimesOut.model_validate(
            render_local(start, end, ZoneInfo("Asia/Kolkata"))
        ),
        created_at_utc=utc(2027, 3, 10, 12),
    )


def test_parent_message_is_in_the_parents_zone() -> None:
    message = parent_message(_booking(21, "America/New_York"))
    assert "When: Tuesday 16 March 2027, 5:00 PM to 6:00 PM EDT (UTC-04:00), New York time" in (
        message
    )
    assert "Mentor: Ananya Iyer" in message
    assert "Child: Leo, grade 5" in message
    assert "https://meet.codeyoung.example/trial/bk_TestBooking0001" in message
    assert "IST" not in message


def test_mentor_message_shows_india_time_first_then_the_parents() -> None:
    message = mentor_message(_booking(21, "America/New_York"))
    lines = message.splitlines()
    india = "When: Wednesday 17 March 2027, 2:30 AM to 3:30 AM IST (UTC+05:30), India time"
    parent = (
        "For the parent: Tuesday 16 March 2027, 5:00 PM to 6:00 PM EDT (UTC-04:00), New York time"
    )
    assert lines.index(india) < lines.index(parent)
    assert "Parent: Dana Whitfield" in lines
    assert "dana@example.com" not in message
    assert "https://meet.codeyoung.example/trial/bk_TestBooking0001" in message


def test_message_for_a_class_across_a_clock_change_labels_both_ends() -> None:
    message = parent_message(_booking(0, "Europe/London", day=28, grade=None))
    assert (
        "When: Sunday 28 March 2027, 12:00 AM GMT (UTC+00:00) to 2:00 AM BST (UTC+01:00), "
        "London time" in message
    )
    assert "Child: Leo\n" in message


def test_noon_and_midnight_on_the_12_hour_clock() -> None:
    message = parent_message(_booking(12, "Europe/London"))
    assert "12:00 PM to 1:00 PM GMT" in message


@pytest.mark.parametrize(
    ("zone", "place"),
    [("Asia/Kolkata", "India"), ("America/New_York", "New York"), ("Europe/London", "London")],
)
def test_place_names(zone: str, place: str) -> None:
    assert place_name(zone) == place
