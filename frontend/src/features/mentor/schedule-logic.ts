import type { MentorDay, MentorSchedule } from "@/api/types"
import { distinctReadings, type ZoneReading } from "@/lib/time"

/** "2 of 2, full", "1 of 2", or "No classes": the day's count against the daily cap. */
export function seatCount(day: MentorDay, cap: number): string {
  if (day.booked_count === 0) return "No classes"
  return day.is_full ? `${day.booked_count} of ${cap}, full` : `${day.booked_count} of ${cap}`
}

export function openSeats(day: MentorDay, cap: number): number {
  return Math.max(cap - day.booked_count, 0)
}

export function hasClasses(schedule: MentorSchedule): boolean {
  return schedule.days.some((day) => day.bookings.length > 0)
}

/** The mentor's zone as their classes read it. Empty when there are no classes to read. */
export function mentorReadings(schedule: MentorSchedule): ZoneReading[] {
  return distinctReadings(
    schedule.days.flatMap((day) =>
      day.bookings.map((booking) => ({
        abbr: booking.mentor_time.tz_abbr,
        offset: booking.mentor_time.utc_offset,
      })),
    ),
  )
}
