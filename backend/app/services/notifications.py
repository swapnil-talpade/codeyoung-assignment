"""The messages that tell the parent and the mentor about a new booking.

Version 1 has no mail integration: each message is rendered for its reader, in the reader's
own zone, and written to the log. Dates use month names and times use a 12-hour clock with
the abbreviation, the UTC offset and a place, because any one of those alone can mislead
(IST is both India and Irish Standard Time; 03/04 is March to an American, April to a Briton).
"""

import logging
from datetime import datetime
from zoneinfo import ZoneInfo

from app.domain.timeutils import abbreviation, format_offset, load_zone, utc_offset
from app.schemas import BookingOut

logger = logging.getLogger("app.notifications")

# English names written out, rather than strftime's, which follow the machine's locale.
_WEEKDAYS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")
_MONTHS = (
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
)
# Zones whose city is not the name people use for the place.
_PLACE_NAMES = {"Asia/Kolkata": "India", "Asia/Calcutta": "India"}


def place_name(zone_name: str) -> str:
    """India for Asia/Kolkata; otherwise the city in the zone name, such as New York."""
    return _PLACE_NAMES.get(zone_name, zone_name.rsplit("/", 1)[-1].replace("_", " "))


def parent_message(booking: BookingOut) -> str:
    parent_zone = load_zone(booking.parent_time.timezone)
    return "\n".join(
        [
            f"Hello {booking.parent.name}, your free trial class is booked.",
            f"When: {_when(booking.start_utc, booking.end_utc, parent_zone)}",
            f"Child: {_child(booking)}",
            f"Mentor: {booking.mentor.name}",
            f"Class link: {booking.class_link}",
        ]
    )


def mentor_message(booking: BookingOut) -> str:
    mentor_zone = load_zone(booking.mentor_time.timezone)
    parent_zone = load_zone(booking.parent_time.timezone)
    return "\n".join(
        [
            f"Hello {booking.mentor.name}, a new trial class has been booked with you.",
            f"When: {_when(booking.start_utc, booking.end_utc, mentor_zone)}",
            f"For the parent: {_when(booking.start_utc, booking.end_utc, parent_zone)}",
            f"Child: {_child(booking)}",
            f"Parent: {booking.parent.name}",
            f"Class link: {booking.class_link}",
        ]
    )


def send_booking_notifications(booking: BookingOut) -> None:
    logger.info("Message to parent for booking %s:\n%s", booking.id, parent_message(booking))
    logger.info("Message to mentor for booking %s:\n%s", booking.id, mentor_message(booking))


def _when(start_utc: datetime, end_utc: datetime, zone: ZoneInfo) -> str:
    """For example "Tuesday 16 March 2027, 5:00 PM to 6:00 PM EDT (UTC-04:00), New York time"."""
    start = start_utc.astimezone(zone)
    end = end_utc.astimezone(zone)
    place = f"{place_name(zone.key)} time"
    if abbreviation(start) == abbreviation(end):
        return f"{_date(start)}, {_clock(start)} to {_clock(end)} {_zone(end)}, {place}"
    # The class spans a clock change, so each end carries its own label.
    return f"{_date(start)}, {_clock(start)} {_zone(start)} to {_clock(end)} {_zone(end)}, {place}"


def _date(local: datetime) -> str:
    return f"{_WEEKDAYS[local.weekday()]} {local.day} {_MONTHS[local.month - 1]} {local.year}"


def _clock(local: datetime) -> str:
    hour = local.hour % 12 or 12
    return f"{hour}:{local.minute:02d} {'AM' if local.hour < 12 else 'PM'}"


def _zone(local: datetime) -> str:
    return f"{abbreviation(local)} (UTC{format_offset(utc_offset(local))})"


def _child(booking: BookingOut) -> str:
    if booking.child.grade is None:
        return booking.child.name
    return f"{booking.child.name}, grade {booking.child.grade}"
