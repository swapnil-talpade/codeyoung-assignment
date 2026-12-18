import { useCallback, useRef, useState } from "react"

import type { Slot } from "@/api/types"

export interface Choice {
  slot: Slot
  /** Sent as the Idempotency-Key header with every attempt to book this slot. */
  key: string
}

/**
 * The parent's place in the timetable: the day in view, the time they have chosen, and
 * a full time they are looking at.
 *
 * A slot's idempotency key is made the first time it is chosen and kept for the life of
 * the page, so every attempt at that slot, retries included, sends the same key. A
 * different slot gets its own key.
 */
export function useSlotChoice() {
  const keys = useRef(new Map<string, string>())
  const [date, setDate] = useState<string | null>(null)
  const [chosen, setChosen] = useState<Choice | null>(null)
  const [inspectedUtc, setInspectedUtc] = useState<string | null>(null)

  const choose = useCallback((slot: Slot): Choice => {
    let key = keys.current.get(slot.start_utc)
    if (!key) {
      key = crypto.randomUUID()
      keys.current.set(slot.start_utc, key)
    }
    const choice = { slot, key }
    setChosen(choice)
    setInspectedUtc(null)
    return choice
  }, [])

  const inspect = useCallback((slot: Slot) => {
    setInspectedUtc(slot.start_utc)
  }, [])

  /** Null lets the day follow the chosen slot, as after the zone changes. */
  const showDate = useCallback((next: string | null) => {
    setDate(next)
    setInspectedUtc(null)
  }, [])

  return { date, chosen, inspectedUtc, choose, inspect, showDate }
}
