/**
 * Booking attempts whose outcome is not known: sent, and not yet settled by the server.
 *
 * If one of them went through, the server refuses any other booking for that email
 * address, and the attempt's idempotency key is the only way back to the booking it made.
 * So an attempt is noted in sessionStorage before it is sent, where the note outlives a
 * reload of the tab, and is struck off once the server has said what became of it. Where
 * storage is unavailable nothing is kept, and the page behaves as it would without this.
 */

import { isRecord } from "@/api/errors"

export interface SentAttempt {
  startUtc: string
  /** The Idempotency-Key the attempt is sent with. */
  key: string
}

const STORAGE_KEY = "trial-booking:unsettled-attempts"

/** More than anyone tries in one sitting. It only stops the list growing without end. */
const MOST_KEPT = 5

function isSentAttempt(value: unknown): value is SentAttempt {
  return isRecord(value) && typeof value.startUtc === "string" && typeof value.key === "string"
}

/** Oldest first. */
export function unsettledAttempts(): SentAttempt[] {
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "[]")
    return Array.isArray(stored) ? stored.filter(isSentAttempt) : []
  } catch {
    // Storage is switched off, or holds something this code did not write.
    return []
  }
}

function keep(attempts: SentAttempt[]): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(attempts.slice(-MOST_KEPT)))
  } catch {
    // Storage is full or switched off.
  }
}

export function noteAttempt(attempt: SentAttempt): void {
  keep([...unsettledAttempts().filter((noted) => noted.key !== attempt.key), attempt])
}

export function settleAttempt(key: string): void {
  keep(unsettledAttempts().filter((noted) => noted.key !== key))
}

export function settleAllAttempts(): void {
  keep([])
}
