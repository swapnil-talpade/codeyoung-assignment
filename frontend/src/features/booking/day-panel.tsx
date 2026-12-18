import { useId } from "react"

import type { Slot, SlotDay } from "@/api/types"
import { TimeSlot } from "@/components/ui/time-slot"
import { ClosedDayNotice, FullSlotNotice } from "@/features/booking/day-notices"
import {
  dayAvailability,
  groupByPeriod,
  hasMixedZones,
  slotCellId,
  type SlotGroup,
} from "@/features/booking/slot-logic"
import type { TimetableActions } from "@/features/booking/timetable"
import { formatClock, formatLongDate, zoneMark } from "@/lib/time"

interface DayPanelProps {
  day: SlotDay
  days: SlotDay[]
  chosenUtc: string | null
  inspectedUtc: string | null
  actions: TimetableActions
}

export function DayPanel({ day, days, chosenUtc, inspectedUtc, actions }: DayPanelProps) {
  // On a clock-change day each time carries its zone, so 1:00 AM BST and 1:00 AM GMT
  // read as the two different hours they are.
  const withZone = hasMixedZones(day.slots)

  return (
    <div className="flex flex-col gap-4 p-4 sm:p-6">
      <h2 className="text-lg font-semibold">{formatLongDate(day.date)}</h2>
      {dayAvailability(day) === "open" ? null : (
        <ClosedDayNotice day={day} days={days} onGoToSlot={actions.goToSlot} />
      )}
      {groupByPeriod(day.slots).map((group) => (
        <PeriodRow
          key={group.period}
          group={group}
          days={days}
          withZone={withZone}
          chosenUtc={chosenUtc}
          inspectedUtc={inspectedUtc}
          actions={actions}
        />
      ))}
    </div>
  )
}

interface PeriodRowProps {
  group: SlotGroup
  days: SlotDay[]
  withZone: boolean
  chosenUtc: string | null
  inspectedUtc: string | null
  actions: TimetableActions
}

/** One ruled row of the timetable: "Afternoon" and its times. */
function PeriodRow({ group, days, withZone, chosenUtc, inspectedUtc, actions }: PeriodRowProps) {
  const headingId = useId()
  const inspected = group.slots.find(
    (slot) => slot.start_utc === inspectedUtc && slot.status === "full",
  )

  return (
    <div className="grid gap-2 border-t border-border pt-4 sm:grid-cols-[8rem_1fr] sm:gap-x-4">
      <h3 id={headingId} className="text-sm font-semibold text-muted-foreground sm:pt-3.5">
        {group.period}
      </h3>
      <ul
        aria-labelledby={headingId}
        className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2"
      >
        {group.slots.map((slot) => (
          <li key={slot.start_utc}>
            <SlotCell
              slot={slot}
              withZone={withZone}
              chosen={slot.start_utc === chosenUtc}
              actions={actions}
            />
          </li>
        ))}
      </ul>
      {inspected ? (
        <FullSlotNotice
          className="sm:col-start-2"
          slot={inspected}
          days={days}
          withZone={withZone}
          onChoose={actions.chooseAndFocus}
        />
      ) : null}
    </div>
  )
}

interface SlotCellProps {
  slot: Slot
  withZone: boolean
  chosen: boolean
  actions: TimetableActions
}

function SlotCell({ slot, withZone, chosen, actions }: SlotCellProps) {
  const full = slot.status === "full"
  const zone = withZone ? zoneMark({ abbr: slot.tz_abbr, offset: slot.utc_offset }) : undefined
  const note = full ? (zone ? `${zone}, full` : "Full") : zone

  return (
    <TimeSlot
      id={slotCellId(slot.start_utc)}
      time={formatClock(slot.start_local)}
      note={note}
      status={slot.status}
      chosen={chosen}
      onClick={() => (full ? actions.inspect(slot) : actions.choose(slot))}
    />
  )
}
