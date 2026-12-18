import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "react-router"

import { createBooking } from "@/api/client"
import { ApiError } from "@/api/errors"
import { toBookingRequest, type Details } from "@/features/booking/details"
import { bookingQuery, slotsKey } from "@/features/booking/queries"
import type { Choice } from "@/features/booking/use-slot-choice"

export interface BookingAttempt {
  choice: Choice
  details: Details
  timezone: string
}

/** Errors after which the times on screen are out of date. */
const STALE_SLOT_CODES = new Set(["SLOT_UNAVAILABLE", "SLOT_NOT_BOOKABLE"])

export function useBookClass() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  return useMutation({
    mutationFn: ({ choice, details, timezone }: BookingAttempt) =>
      createBooking(toBookingRequest(details, choice.slot.start_utc, timezone), choice.key),
    onSuccess: (booking) => {
      // The confirmation page opens with the booking already in hand.
      queryClient.setQueryData(bookingQuery(booking.id).queryKey, booking)
      // Stale, not refetched now: the page is about to close, and reloads them if it reopens.
      void queryClient.invalidateQueries({ queryKey: slotsKey, refetchType: "none" })
      void navigate(`/bookings/${booking.id}`)
    },
    onError: (error) => {
      if (error instanceof ApiError && STALE_SLOT_CODES.has(error.code)) {
        void queryClient.invalidateQueries({ queryKey: slotsKey })
      }
    },
  })
}
