import type { MentorDay } from "@/api/types"
import { Seat } from "@/components/ui/seat"
import { SkeletonText } from "@/components/ui/skeleton"
import { ClassSeat } from "@/features/mentor/class-seat"
import { openSeats, seatCount } from "@/features/mentor/schedule-logic"
import { formatLongDate } from "@/lib/time"

const DAY = "flex flex-col gap-3 border-t border-border py-4"
const DAY_HEADING = "flex flex-wrap items-baseline justify-between gap-x-4"

/**
 * A day on the mentor's calendar, drawn as its seats under the daily cap: a full day is
 * every seat filled, and a day with room shows its open seats. A day with no classes
 * collapses to one line, so a fortnight stays easy to scan.
 */
export function ScheduleDay({ day, cap }: { day: MentorDay; cap: number }) {
  return (
    <li className={DAY}>
      <div className={DAY_HEADING}>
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

/**
 * A day while the classes are loading. It is drawn as a day with no classes, the least a
 * day can be, so a day only ever grows when its classes arrive.
 */
export function ScheduleDaySkeleton() {
  return (
    <li className={DAY}>
      <div className={DAY_HEADING}>
        <p className="text-lg">
          <SkeletonText className="w-44" />
        </p>
        <p>
          <SkeletonText className="w-20" />
        </p>
      </div>
    </li>
  )
}
