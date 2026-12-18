import type { Slot, SlotDay } from "@/api/types"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { TimeSlot } from "@/components/ui/time-slot"
import {
  dayAvailability,
  inTimeOrder,
  nearestOpenSlots,
  nearestOpenSlotToDay,
  shortDate,
  slotDate,
  slotTime,
} from "@/features/booking/slot-logic"
import { formatClock, formatLongDate, zoneMark } from "@/lib/time"

interface ClosedDayNoticeProps {
  day: SlotDay
  days: SlotDay[]
  onGoToSlot: (slot: Slot) => void
}

/** A day with nothing open says why, and points to the nearest time that is. */
export function ClosedDayNotice({ day, days, onGoToSlot }: ClosedDayNoticeProps) {
  const date = formatLongDate(day.date)
  const next = nearestOpenSlotToDay(days, day.date)
  const title =
    dayAvailability(day) === "full"
      ? `All mentors are booked on ${date}.`
      : `No classes run on ${date}.`

  return (
    <Alert>
      <AlertTitle>{title}</AlertTitle>
      {next ? (
        <AlertDescription>
          <p>
            The nearest open time is {formatClock(next.start_local)} on{" "}
            {formatLongDate(next.start_local)}.
          </p>
          <div>
            <Button variant="outline" onClick={() => onGoToSlot(next)}>
              Go to {formatLongDate(next.start_local)}
            </Button>
          </div>
        </AlertDescription>
      ) : null}
    </Alert>
  )
}

interface FullSlotNoticeProps {
  slot: Slot
  days: SlotDay[]
  withZone: boolean
  onChoose: (slot: Slot) => void
  className?: string
}

/** Shown beside a full time the parent picked: why, and the three nearest open times. */
export function FullSlotNotice({ slot, days, withZone, onChoose, className }: FullSlotNoticeProps) {
  const nearest = inTimeOrder(nearestOpenSlots(days, slot.start_utc))

  return (
    <Alert className={className}>
      <AlertTitle>{slotTime(slot, withZone)} is fully booked.</AlertTitle>
      <AlertDescription>
        <p>
          {nearest.length > 0
            ? "Every mentor who teaches then is booked. These are the nearest open times:"
            : "Every mentor who teaches then is booked, and no other times are open in the next two weeks."}
        </p>
        {nearest.length > 0 ? (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2">
            {nearest.map((open) => (
              <li key={open.start_utc}>
                <TimeSlot
                  time={formatClock(open.start_local)}
                  note={nearestNote(open, slot, withZone)}
                  aria-label={`Choose ${formatClock(open.start_local)} on ${formatLongDate(open.start_local)}`}
                  onClick={() => onChoose(open)}
                />
              </li>
            ))}
          </ul>
        ) : null}
      </AlertDescription>
    </Alert>
  )
}

/** Another day's date, or the zone on a clock-change day, so each time is unambiguous. */
function nearestNote(open: Slot, full: Slot, withZone: boolean): string | undefined {
  if (slotDate(open) !== slotDate(full)) return shortDate(open)
  return withZone ? zoneMark({ abbr: open.tz_abbr, offset: open.utc_offset }) : undefined
}
