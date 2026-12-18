import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "react-router"

import { createBooking } from "@/api/client"
import { ApiError, isRecord } from "@/api/errors"
import type { Booking } from "@/api/types"
import { toBookingRequest, type Details } from "@/features/booking/details"
import { bookingQuery, slotsKey } from "@/features/booking/queries"
import {
  noteAttempt,
  settleAllAttempts,
  settleAttempt,
  unsettledAttempts,
  type SentAttempt,
} from "@/features/booking/unsettled-attempts"
import type { Choice } from "@/features/booking/use-slot-choice"

export interface BookingAttempt {
  choice: Choice
  details: Details
  timezone: string
}

interface Booked {
  booking: Booking
  /** True when this is the booking an earlier attempt made, not the one just asked for. */
  foundAgain: boolean
}

/** Whether the confirmation page was opened on a booking that was found again. */
export function wasFoundAgain(locationState: unknown): boolean {
  return isRecord(locationState) && locationState.foundAgain === true
}

/** Errors after which the times on screen are out of date. */
const STALE_SLOT_CODES = new Set(["SLOT_UNAVAILABLE", "SLOT_NOT_BOOKABLE"])

/**
 * Refusals that settle an attempt: the server looks the key up before it applies any of
 * these rules, so each means that no booking was made with it.
 */
const SETTLING_CODES = new Set(["ALREADY_BOOKED", ...STALE_SLOT_CODES])

/**
 * Sends one attempt. It is noted before it leaves and struck off only when the server
 * settles it, so an attempt cut short by a lost connection, the time limit, a server
 * error or a reload of the page stays on record.
 */
async function send(attempt: SentAttempt, details: Details, timezone: string): Promise<Booking> {
  noteAttempt(attempt)
  try {
    const request = toBookingRequest(details, attempt.startUtc, timezone)
    const booking = await createBooking(request, attempt.key)
    // One attempt went through, which settles the rest: an email holds one class at a time.
    settleAllAttempts()
    return booking
  } catch (error) {
    if (error instanceof ApiError && SETTLING_CODES.has(error.code)) settleAttempt(attempt.key)
    throw error
  }
}

async function book({ choice, details, timezone }: BookingAttempt): Promise<Booked> {
  const attempt = { startUtc: choice.slot.start_utc, key: choice.key }
  try {
    return { booking: await send(attempt, details, timezone), foundAgain: false }
  } catch (error) {
    if (error instanceof ApiError && error.code === "ALREADY_BOOKED") {
      const earlier = await findEarlierBooking(details, timezone)
      if (earlier) return { booking: earlier, foundAgain: true }
    }
    throw error
  }
}

/**
 * "Already booked" may be about an attempt from this browser that went through although
 * its answer never arrived. The parent then has a class but no confirmation, and cannot
 * book another. Sending such an attempt again with its own key returns the booking if it
 * made one. It cannot make a new one: the server has just refused one for this email.
 */
async function findEarlierBooking(details: Details, timezone: string): Promise<Booking | null> {
  // Newest first: of the attempts that went through, the latest is the one still to come.
  for (const attempt of unsettledAttempts().reverse()) {
    try {
      const booking = await send(attempt, details, timezone)
      return booking.status === "CONFIRMED" ? booking : null
    } catch {
      // Refused, or unanswered again. `send` has struck it off or left it noted to match.
    }
  }
  return null
}

export function useBookClass() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  return useMutation({
    mutationFn: book,
    onSuccess: ({ booking, foundAgain }) => {
      // The confirmation page opens with the booking already in hand.
      queryClient.setQueryData(bookingQuery(booking.id).queryKey, booking)
      // Stale, not refetched now: the page is about to close, and reloads them if it reopens.
      void queryClient.invalidateQueries({ queryKey: slotsKey, refetchType: "none" })
      void navigate(`/bookings/${booking.id}`, { state: { foundAgain } })
    },
    onError: (error) => {
      if (error instanceof ApiError && STALE_SLOT_CODES.has(error.code)) {
        void queryClient.invalidateQueries({ queryKey: slotsKey })
      }
    },
  })
}
