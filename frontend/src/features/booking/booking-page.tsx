import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { flushSync } from "react-dom"

import type { Slot, SlotDay } from "@/api/types"
import { useAnnounce } from "@/components/announce-context"
import { LoadError } from "@/components/load-error"
import { Page } from "@/components/page"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { BookingDetails } from "@/features/booking/booking-details"
import { describeBookingProblem } from "@/features/booking/booking-problem"
import { EMPTY_DETAILS } from "@/features/booking/details"
import { slotsQuery } from "@/features/booking/queries"
import {
  defaultDate,
  findSlot,
  hasOpenSlots,
  listTimes,
  nearestOpenSlots,
  slotCellId,
  slotDate,
  zoneReadingsFor,
} from "@/features/booking/slot-logic"
import { Timetable, type TimetableActions } from "@/features/booking/timetable"
import { TimetableSkeleton } from "@/features/booking/timetable-skeleton"
import { useBookClass } from "@/features/booking/use-book-class"
import { useSlotChoice } from "@/features/booking/use-slot-choice"
import { useZone } from "@/features/booking/use-zone"
import { ZoneLine } from "@/features/booking/zone-line"
import { formatClock, formatLongDate, formatTimeRange } from "@/lib/time"
import { canonicalZone, placeName } from "@/lib/zones"

export function BookingPage() {
  const [zone, setZone] = useZone()
  const slots = useQuery(slotsQuery(zone))
  const choice = useSlotChoice()
  const [details, setDetails] = useState(EMPTY_DETAILS)
  const booking = useBookClass()
  const announce = useAnnounce()
  const problem = useMemo(
    () => (booking.error ? describeBookingProblem(booking.error) : null),
    [booking.error],
  )

  const data = slots.data
  const days = data?.days ?? []
  const shownZone = data?.timezone ?? zone
  const rejectedZone = data && canonicalZone(data.timezone) !== canonicalZone(zone) ? zone : null
  const activeDate =
    choice.date && days.some((day) => day.date === choice.date)
      ? choice.date
      : defaultDate(days, choice.chosen?.slot.start_utc ?? null)
  // The slot as the latest list renders it; the remembered copy if it has left the list.
  const chosenSlot = choice.chosen
    ? (findSlot(days, choice.chosen.slot.start_utc) ?? choice.chosen.slot)
    : null

  function choose(slot: Slot) {
    if (booking.isPending) return
    booking.reset()
    choice.choose(slot)
    announce(
      `You chose ${formatTimeRange(slot, { withZone: true })} on ${formatLongDate(slot.start_local)}. Your details come next.`,
    )
  }

  const actions: TimetableActions = {
    showDate: choice.showDate,
    choose,
    inspect: (slot) => {
      choice.inspect(slot)
      announce(fullSlotMessage(slot, days))
    },
    goToSlot: (slot) => {
      flushSync(() => choice.showDate(slotDate(slot)))
      focusSlotCell(slot)
    },
    chooseAndFocus: (slot) => {
      flushSync(() => {
        choose(slot)
        choice.showDate(slotDate(slot))
      })
      focusSlotCell(slot)
    },
  }

  function changeZone(next: string) {
    setZone(next)
    choice.showDate(null)
    booking.reset()
    announce(`Times are now shown in ${placeName(next)} time.`)
  }

  function book(slot: Slot) {
    if (!data) return
    booking.mutate({ choice: choice.choose(slot), details, timezone: data.timezone })
  }

  return (
    <Page
      title="Book a free trial class"
      lead={<p>One hour, live and one to one, with a coding mentor in India.</p>}
    >
      <div className="flex flex-col gap-4">
        <ZoneLine
          zone={shownZone}
          readings={activeDate ? zoneReadingsFor(days, activeDate) : []}
          pending={slots.isPending}
          rejectedZone={rejectedZone}
          onChange={changeZone}
        />
        {/* A failed background refresh keeps the last list, which is still worth showing. */}
        {data ? (
          hasOpenSlots(days) && activeDate ? (
            <Timetable
              days={days}
              activeDate={activeDate}
              chosenUtc={chosenSlot?.start_utc ?? null}
              inspectedUtc={choice.inspectedUtc}
              actions={actions}
            />
          ) : (
            <FullyBookedNotice />
          )
        ) : slots.isPending ? (
          <TimetableSkeleton />
        ) : (
          <LoadError
            message="We couldn't load times just now."
            onRetry={() => void slots.refetch()}
            retrying={slots.isFetching}
          />
        )}
      </div>

      {data && chosenSlot ? (
        <BookingDetails
          slot={chosenSlot}
          details={details}
          onDetailsChange={setDetails}
          problem={problem}
          pending={booking.isPending}
          onBook={book}
          onDismissProblem={booking.reset}
          onChangeTime={() => actions.goToSlot(chosenSlot)}
        />
      ) : null}
    </Page>
  )
}

function FullyBookedNotice() {
  return (
    <Alert>
      <AlertTitle>We're fully booked for the next two weeks.</AlertTitle>
      <AlertDescription>
        <p>New times open every day, so please check back tomorrow.</p>
      </AlertDescription>
    </Alert>
  )
}

function fullSlotMessage(slot: Slot, days: SlotDay[]): string {
  const nearest = nearestOpenSlots(days, slot.start_utc)
  const opening = `${formatClock(slot.start_local)} is fully booked.`
  return nearest.length > 0
    ? `${opening} The nearest open times are ${listTimes(nearest, slot)}.`
    : `${opening} No other times are open in the next two weeks.`
}

/** Focus the slot's cell, or the day's tab if the slot is no longer listed. */
function focusSlotCell(slot: Slot) {
  const target =
    document.getElementById(slotCellId(slot.start_utc)) ??
    document.querySelector<HTMLElement>('[data-slot="day-tab"][data-state="active"]')
  target?.focus()
}
