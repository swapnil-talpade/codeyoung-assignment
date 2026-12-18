import { useEffect, useRef, type RefObject } from "react"

import type { Slot, SlotDay } from "@/api/types"
import { Card } from "@/components/ui/card"
import { DayTab, DayTabList, DayTabPanel, DayTabs } from "@/components/ui/day-tabs"
import { DayPanel } from "@/features/booking/day-panel"
import { dayAvailability, dayStatus } from "@/features/booking/slot-logic"
import { formatShortDay } from "@/lib/time"

export interface TimetableActions {
  showDate: (date: string) => void
  choose: (slot: Slot) => void
  inspect: (slot: Slot) => void
  /** Shows the slot's day and puts focus on its cell. */
  goToSlot: (slot: Slot) => void
  /** Chooses the slot, shows its day and puts focus on its cell. */
  chooseAndFocus: (slot: Slot) => void
}

interface TimetableProps {
  days: SlotDay[]
  activeDate: string
  chosenUtc: string | null
  inspectedUtc: string | null
  actions: TimetableActions
}

/** The fortnight as a timetable: a header row of days, and the day in view below it. */
export function Timetable({ days, activeDate, chosenUtc, inspectedUtc, actions }: TimetableProps) {
  const listRef = useRef<HTMLDivElement>(null)
  useActiveTabInView(listRef, activeDate)

  return (
    <Card padding="none" className="overflow-hidden">
      <DayTabs value={activeDate} onValueChange={actions.showDate}>
        <DayTabList ref={listRef} aria-label="Days">
          {days.map((day) => {
            const { weekday, day: dayOfMonth, month } = formatShortDay(day.date)
            return (
              <DayTab
                key={day.date}
                value={day.date}
                weekday={weekday}
                day={dayOfMonth}
                month={month}
                status={dayStatus(day)}
                availability={dayAvailability(day)}
              />
            )
          })}
        </DayTabList>
        {days.map((day) => (
          <DayTabPanel key={day.date} value={day.date}>
            <DayPanel
              day={day}
              days={days}
              chosenUtc={chosenUtc}
              inspectedUtc={inspectedUtc}
              actions={actions}
            />
          </DayTabPanel>
        ))}
      </DayTabs>
    </Card>
  )
}

/**
 * On a phone the day row scrolls sideways. When the day changes from elsewhere on the
 * page, scroll the row (and only the row) so its tab is in view.
 */
function useActiveTabInView(listRef: RefObject<HTMLDivElement | null>, activeDate: string) {
  useEffect(() => {
    const list = listRef.current
    const tab = list?.querySelector<HTMLElement>('[data-state="active"]')
    if (!list || !tab) return
    const start = tab.offsetLeft
    const end = start + tab.offsetWidth
    if (start < list.scrollLeft || end > list.scrollLeft + list.clientWidth) {
      list.scrollTo({ left: start - (list.clientWidth - tab.offsetWidth) / 2 })
    }
  }, [listRef, activeDate])
}
