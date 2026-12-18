import { useEffect, useRef, useState, type Ref, type RefObject } from "react"

import type { Slot } from "@/api/types"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Highlight } from "@/components/ui/highlight"
import type { BookingProblem } from "@/features/booking/booking-problem"
import {
  fieldId,
  firstInvalidField,
  validateDetails,
  type Details,
  type DetailsErrors,
  type DetailsField,
} from "@/features/booking/details"
import { DetailsFields } from "@/features/booking/details-fields"
import { inTimeOrder, timeRelativeTo } from "@/features/booking/slot-logic"
import { formatClock, formatLongDate, formatTimeRange } from "@/lib/time"

interface BookingDetailsProps {
  slot: Slot
  details: Details
  onDetailsChange: (details: Details) => void
  problem: BookingProblem | null
  pending: boolean
  onBook: (slot: Slot) => void
  onDismissProblem: () => void
  onChangeTime: () => void
}

/** The chosen class, the parent's details, and what happened when they tried to book. */
export function BookingDetails({
  slot,
  details,
  onDetailsChange,
  problem,
  pending,
  onBook,
  onDismissProblem,
  onChangeTime,
}: BookingDetailsProps) {
  const [clientErrors, setClientErrors] = useState<DetailsErrors>({})
  const problemRef = useRef<HTMLDivElement>(null)
  useFocusProblem(problem, problemRef)

  const errors = { ...(problem?.kind === "fields" ? problem.fields : {}), ...clientErrors }
  const slotGone = problem?.kind === "slot-taken" || problem?.kind === "slot-closed"

  function submit(target: Slot) {
    const found = validateDetails(details)
    setClientErrors(found)
    const first = firstInvalidField(found)
    if (first) {
      document.getElementById(fieldId(first))?.focus()
      return
    }
    onBook(target)
  }

  function change(field: DetailsField, value: string) {
    const next = { ...details, [field]: value }
    onDetailsChange(next)
    // A message beside a field goes as soon as the field is put right.
    if (clientErrors[field]) {
      setClientErrors((current) => ({ ...current, [field]: validateDetails(next)[field] }))
    }
    if (problem?.kind === "fields") onDismissProblem()
  }

  return (
    <section aria-labelledby="your-class" className="flex flex-col gap-6 border-t border-border pt-6">
      <div className="flex flex-col gap-2">
        <h2 id="your-class" className="text-sm font-semibold text-muted-foreground">
          Your class
        </h2>
        {problem?.kind === "slot-taken" ? (
          <SlotTakenNotice
            ref={problemRef}
            slot={slot}
            alternatives={problem.alternatives}
            pending={pending}
            onBook={submit}
          />
        ) : problem?.kind === "slot-closed" ? (
          <SlotClosedNotice ref={problemRef} onChangeTime={onChangeTime} />
        ) : (
          <ClassSummary slot={slot} onChangeTime={onChangeTime} />
        )}
      </div>

      <form
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault()
          submit(slot)
        }}
      >
        <DetailsFields details={details} errors={errors} onChange={change} />
        {problem?.kind === "message" ? (
          <Alert variant="error" ref={problemRef} tabIndex={-1}>
            <AlertTitle>{problem.title}</AlertTitle>
            <AlertDescription>
              <p>{problem.detail}</p>
            </AlertDescription>
          </Alert>
        ) : null}
        {problem?.kind === "fields" && problem.general.length > 0 ? (
          <Alert variant="error" ref={problemRef} tabIndex={-1}>
            <AlertTitle>Some details need checking.</AlertTitle>
            <AlertDescription>
              {problem.general.map((message) => (
                <p key={message}>{message}</p>
              ))}
            </AlertDescription>
          </Alert>
        ) : null}
        {slotGone ? null : (
          <div>
            <Button type="submit" disabled={pending} className="w-full sm:w-auto">
              {pending ? "Booking this class…" : "Book this class"}
            </Button>
          </div>
        )}
      </form>
    </section>
  )
}

/**
 * After a failed attempt the Book button may be gone, so focus moves to what replaced
 * it: the first field the server questioned, or the notice that explains what happened.
 */
function useFocusProblem(problem: BookingProblem | null, ref: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    if (!problem) return
    const field = problem.kind === "fields" ? firstInvalidField(problem.fields) : undefined
    const target = field ? document.getElementById(fieldId(field)) : ref.current
    target?.focus()
  }, [problem, ref])
}

function ClassSummary({ slot, onChangeTime }: { slot: Slot; onChangeTime: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4">
      <p className="text-lg">
        {formatLongDate(slot.start_local)},{" "}
        {/* Keyed by slot, so the highlighter wipes in again for each new choice. An inline
            block, so on a narrow screen the time moves to the next line in one piece. */}
        <Highlight key={slot.start_utc} wipe className="inline-block font-semibold tabular-nums">
          {formatTimeRange(slot, { withZone: true })}
        </Highlight>
      </p>
      <Button variant="link" size="compact" onClick={onChangeTime}>
        Change time
      </Button>
    </div>
  )
}

interface SlotTakenNoticeProps {
  ref: Ref<HTMLDivElement>
  slot: Slot
  alternatives: Slot[]
  pending: boolean
  onBook: (slot: Slot) => void
}

function SlotTakenNotice({ ref, slot, alternatives, pending, onBook }: SlotTakenNoticeProps) {
  return (
    <Alert variant="error" ref={ref} tabIndex={-1}>
      <AlertTitle>
        {formatClock(slot.start_local)} on {formatLongDate(slot.start_local)} was just taken.
      </AlertTitle>
      <AlertDescription>
        {alternatives.length > 0 ? (
          <>
            <p>
              These are the closest times still open. Your details are kept, so you can book one
              straight away.
            </p>
            <ul className="flex flex-wrap gap-2">
              {inTimeOrder(alternatives).map((alternative) => (
                <li key={alternative.start_utc}>
                  <Button variant="outline" disabled={pending} onClick={() => onBook(alternative)}>
                    Book {timeRelativeTo(alternative, slot)}
                  </Button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>No other times are open in the next two weeks. Please check back tomorrow.</p>
        )}
      </AlertDescription>
    </Alert>
  )
}

function SlotClosedNotice({ ref, onChangeTime }: { ref: Ref<HTMLDivElement>; onChangeTime: () => void }) {
  return (
    <Alert variant="error" ref={ref} tabIndex={-1}>
      <AlertTitle>That time can no longer be booked.</AlertTitle>
      <AlertDescription>
        <p>The times above have been updated. Choose another one.</p>
        <div>
          <Button variant="outline" onClick={onChangeTime}>
            Choose another time
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  )
}
