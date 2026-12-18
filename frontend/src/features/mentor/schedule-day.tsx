import type { MentorDay } from "@/api/types"
import { Seat } from "@/components/ui/seat"
import { ClassSeat } from "@/features/mentor/class-seat"
import { openSeats, seatCount } from "@/features/mentor/schedule-logic"
import { formatLongDate } from "@/lib/time"

/**
 * A day on the mentor's calendar, drawn as its seats under the daily cap: a full day is
 * every seat filled, and a day with room shows its open seats. A day with no classes
 * collapses to one line, so a fortnight stays easy to scan.
 */
export function ScheduleDay({ day, cap }: { day: MentorDay; cap: number }) {
  return (
    <li className="flex flex-col gap-3 border-t border-border py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="text-lg font-semibold">{formatLongDate(day.date)}</h2>
        <p className={day.is_full ? "font-semibold" : "text-muted-foreground"}>
          {seatCount(day, cap)}
        </p>
      </div>
      {day.bookings.length > 0 ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {day.bookings.map((mentorClass) => (
            <li key={mentorClass.start_utc}>
              <ClassSeat mentorClass={mentorClass} />
            </li>
          ))}
          {Array.from({ length: openSeats(day, cap) }, (_, index) => (
            <li key={`open-${index}`}>
              {/* As tall as the class beside it, so the day reads as two seats. */}
              <Seat state="open" className="h-full">
                Open seat
              </Seat>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  )
}
