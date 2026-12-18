/**
 * The wire contract, as backend/app/schemas.py defines it. Fields ending _utc are
 * instants ("2027-03-16T21:00:00Z"); fields ending _local are already converted for
 * display and carry their offset ("2027-03-16T17:00:00-04:00").
 */

import type { LocalTimes } from "@/lib/time"

export interface ZonedTimes extends LocalTimes {
  timezone: string
}

export type SlotStatus = "available" | "full"

export interface Slot extends LocalTimes {
  start_utc: string
  end_utc: string
  status: SlotStatus
}

export interface SlotDay {
  date: string
  available_count: number
  slots: Slot[]
}

export interface SlotsResponse {
  timezone: string
  from: string
  to: string
  days: SlotDay[]
}

/** A confirmed class that has ended is reported as COMPLETED. */
export type BookingStatus = "CONFIRMED" | "COMPLETED" | "CANCELLED"

export interface Child {
  name: string
  grade: number | null
}

export interface Booking {
  id: string
  status: BookingStatus
  start_utc: string
  end_utc: string
  class_link: string
  parent: { name: string; email: string }
  child: Child
  mentor: { name: string; bio: string }
  parent_time: ZonedTimes
  mentor_time: ZonedTimes
  created_at_utc: string
}

export interface BookingRequest {
  start_utc: string
  parent: { name: string; email: string; timezone: string }
  child: Child
}

export interface Mentor {
  id: number
  name: string
  timezone: string
}

export interface MentorsResponse {
  mentors: Mentor[]
}

/**
 * A class as its mentor sees it. The mentor pages have no login, so this deliberately
 * leaves out the parent's email and the booking id that opens their confirmation page.
 */
export interface MentorClass {
  status: BookingStatus
  start_utc: string
  end_utc: string
  mentor_time: ZonedTimes
  parent_time: ZonedTimes
  parent: { name: string }
  child: Child
  class_link: string
}

export interface MentorDay {
  date: string
  booked_count: number
  is_full: boolean
  bookings: MentorClass[]
}

export interface MentorSchedule {
  mentor: Mentor
  from: string
  to: string
  max_classes_per_day: number
  days: MentorDay[]
}
