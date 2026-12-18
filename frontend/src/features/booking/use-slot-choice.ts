import { useCallback, useRef, useState } from "react"

import type { Slot } from "@/api/types"

export interface Choice {
  slot: Slot
  /** Sent as the Idempotency-Key header with every attempt to book this slot. */
  key: string
}

/**
 * 128 random bits as 32 hex digits. Not crypto.randomUUID, which browsers provide only on
 * HTTPS and localhost: on a plain http:// address, such as the dev server opened from a
 * phone, it is missing and choosing a time would do nothing.
 */
function newKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")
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
      key = newKey()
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
