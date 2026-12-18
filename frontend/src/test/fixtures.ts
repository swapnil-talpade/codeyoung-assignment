/**
 * Responses shaped like the server's, built from the examples in the design doc. The
 * arithmetic here is for building test data only; the app never converts times.
 */

import type {
  Booking,
  Child,
  MentorClass,
  MentorDay,
  MentorSchedule,
  Slot,
  SlotDay,
  SlotStatus,
  SlotsResponse,
  ZonedTimes,
} from "@/api/types"

const HOUR = 3_600_000

function utcOf(local: string, plusMs = 0): string {
  return new Date(Date.parse(local) + plusMs).toISOString().replace(".000Z", "Z")
}

/** The wall clock one hour later, in the same offset. */
function hourLater(local: string): string {
  const wall = Date.parse(`${local.slice(0, 19)}Z`) + HOUR
  return `${new Date(wall).toISOString().slice(0, 19)}${local.slice(-6)}`
}

interface End {
  local: string
  abbr: string
}

export function slot(
  startLocal: string,
  abbr: string,
  status: SlotStatus = "available",
  end: End = { local: hourLater(startLocal), abbr },
): Slot {
  return {
    start_utc: utcOf(startLocal),
    end_utc: utcOf(startLocal, HOUR),
    start_local: startLocal,
    end_local: end.local,
    tz_abbr: abbr,
    end_tz_abbr: end.abbr,
    utc_offset: startLocal.slice(-6),
    status,
  }
}

export function day(date: string, slots: Slot[]): SlotDay {
  return {
    date,
    available_count: slots.filter((s) => s.status === "available").length,
    slots,
  }
}

function newYork(date: string, time: string, status: SlotStatus = "available"): Slot {
  return slot(`${date}T${time}:00-04:00`, "EDT", status)
}

/**
 * New York in March 2027. Monday is fully booked, Tuesday is the doc's sketch (4:00 PM is
 * full, and its nearest open times are 5:00 PM, then 2:00 PM and 6:00 PM, which tie),
 * no classes run on Wednesday, and Thursday has two open times.
 */
export function newYorkSlots(): SlotsResponse {
  return {
    timezone: "America/New_York",
    from: "2027-03-15",
    to: "2027-03-18",
    days: [
      day("2027-03-15", [
        newYork("2027-03-15", "17:00", "full"),
        newYork("2027-03-15", "18:00", "full"),
      ]),
      day("2027-03-16", [
        newYork("2027-03-16", "09:00"),
        newYork("2027-03-16", "10:00"),
        newYork("2027-03-16", "14:00"),
        newYork("2027-03-16", "15:00", "full"),
        newYork("2027-03-16", "16:00", "full"),
        newYork("2027-03-16", "17:00"),
        newYork("2027-03-16", "18:00"),
        newYork("2027-03-16", "19:00", "full"),
      ]),
      day("2027-03-17", []),
      day("2027-03-18", [newYork("2027-03-18", "09:00"), newYork("2027-03-18", "10:00")]),
    ],
  }
}

/** London on Sunday 31 October 2027, when 1:00 AM happens twice: first BST, then GMT. */
export function londonAutumnSlots(): SlotsResponse {
  return {
    timezone: "Europe/London",
    from: "2027-10-31",
    to: "2027-10-31",
    days: [
      day("2027-10-31", [
        slot("2027-10-31T00:00:00+01:00", "BST"),
        slot("2027-10-31T01:00:00+01:00", "BST", "available", {
          local: "2027-10-31T01:00:00+00:00",
          abbr: "GMT",
        }),
        slot("2027-10-31T01:00:00+00:00", "GMT"),
        slot("2027-10-31T02:00:00+00:00", "GMT", "full"),
      ]),
    ],
  }
}

/** Every day either full or without classes. */
export function fullyBookedSlots(): SlotsResponse {
  const slots = newYorkSlots()
  return {
    ...slots,
    days: slots.days.map((d) =>
      day(
        d.date,
        d.slots.map((s) => ({ ...s, status: "full" })),
      ),
    ),
  }
}

function zoned(timezone: string, startLocal: string, abbr: string): ZonedTimes {
  return {
    timezone,
    start_local: startLocal,
    end_local: hourLater(startLocal),
    tz_abbr: abbr,
    end_tz_abbr: abbr,
    utc_offset: startLocal.slice(-6),
  }
}

/** The doc's booking: Dana Whitfield in New York books Leo with Ananya Iyer. */
export function booking(overrides: Partial<Booking> = {}): Booking {
  return {
    id: "bk_9f3KqT7xLm2VbN4c",
    status: "CONFIRMED",
    start_utc: "2027-03-16T21:00:00Z",
    end_utc: "2027-03-16T22:00:00Z",
    class_link: "https://meet.codeyoung.example/trial/Qm7TzR4kWc9LpX2a",
    parent: { name: "Dana Whitfield", email: "dana@example.com" },
    child: { name: "Leo", grade: 5 },
    mentor: { name: "Ananya Iyer", bio: "Teaches Scratch and Python to ages 8 to 14." },
    parent_time: zoned("America/New_York", "2027-03-16T17:00:00-04:00", "EDT"),
    mentor_time: zoned("Asia/Kolkata", "2027-03-17T02:30:00+05:30", "IST"),
    created_at_utc: "2027-03-10T15:04:05Z",
    ...overrides,
  }
}

interface ClassSpec {
  /** The token at the end of the class link. */
  room: string
  mentorStart: string
  parentStart: string
  parentZone: string
  parentAbbr: string
  parentName: string
  child: Child
  status?: MentorClass["status"]
}

function mentorClass(spec: ClassSpec): MentorClass {
  return {
    status: spec.status ?? "CONFIRMED",
    start_utc: utcOf(spec.mentorStart),
    end_utc: utcOf(spec.mentorStart, HOUR),
    mentor_time: zoned("Asia/Kolkata", spec.mentorStart, "IST"),
    parent_time: zoned(spec.parentZone, spec.parentStart, spec.parentAbbr),
    parent: { name: spec.parentName },
    child: spec.child,
    class_link: `https://meet.codeyoung.example/trial/${spec.room}`,
  }
}

function mentorDay(date: string, bookings: MentorClass[]): MentorDay {
  return { date, booked_count: bookings.length, is_full: bookings.length >= 2, bookings }
}

/**
 * Ananya Iyer's fortnight, as in the doc's sketch: one class that has ended on the 16th,
 * a full day on the 17th whose two classes fall on the 16th for the parents, one class
 * on the 18th, and nothing on the 19th.
 */
export function ananyaSchedule(): MentorSchedule {
  return {
    mentor: { id: 4, name: "Ananya Iyer", timezone: "Asia/Kolkata" },
    from: "2027-03-16",
    to: "2027-03-19",
    max_classes_per_day: 2,
    days: [
      mentorDay("2027-03-16", [
        mentorClass({
          room: "Hd2Kq8ZsLp40VxTe",
          status: "COMPLETED",
          mentorStart: "2027-03-16T01:30:00+05:30",
          parentStart: "2027-03-15T16:00:00-04:00",
          parentZone: "America/New_York",
          parentAbbr: "EDT",
          parentName: "Tom Reid",
          child: { name: "Maya", grade: 6 },
        }),
      ]),
      mentorDay("2027-03-17", [
        mentorClass({
          room: "Rm7cJ1yQwE5nUb3G",
          mentorStart: "2027-03-17T00:30:00+05:30",
          parentStart: "2027-03-16T19:00:00+00:00",
          parentZone: "Europe/London",
          parentAbbr: "GMT",
          parentName: "Imogen Clarke",
          child: { name: "Freya", grade: 4 },
        }),
        mentorClass({
          room: "Qm7TzR4kWc9LpX2a",
          mentorStart: "2027-03-17T02:30:00+05:30",
          parentStart: "2027-03-16T17:00:00-04:00",
          parentZone: "America/New_York",
          parentAbbr: "EDT",
          parentName: "Dana Whitfield",
          child: { name: "Leo", grade: 5 },
        }),
      ]),
      mentorDay("2027-03-18", [
        mentorClass({
          room: "Tn6Wg0PaYk2MsD9f",
          mentorStart: "2027-03-18T01:30:00+05:30",
          parentStart: "2027-03-17T16:00:00-04:00",
          parentZone: "America/New_York",
          parentAbbr: "EDT",
          parentName: "Marcus Bell",
          child: { name: "Nora", grade: null },
        }),
      ]),
      mentorDay("2027-03-19", []),
    ],
  }
}

export function emptySchedule(): MentorSchedule {
  const schedule = ananyaSchedule()
  return { ...schedule, days: schedule.days.map((d) => mentorDay(d.date, [])) }
}
