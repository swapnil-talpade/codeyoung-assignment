/** What a failed booking attempt means for the parent, and what they can do next. */

import { ApiError, NetworkError, refusedFields, slotAlternatives } from "@/api/errors"
import type { Slot } from "@/api/types"
import {
  firstInvalidField,
  fromRefusedFields,
  type DetailsErrors,
} from "@/features/booking/details"

export type BookingProblem =
  /** Taken between viewing and booking. The server offers the nearest open times. */
  | { kind: "slot-taken"; alternatives: Slot[] }
  /** Now too soon, or otherwise closed. The slots are reloaded. */
  | { kind: "slot-closed" }
  /** The server refused something typed into the form. */
  | { kind: "fields"; fields: DetailsErrors }
  /** Anything else: a message, and the same button to try again. */
  | { kind: "message"; title: string; detail: string }

const SAFE_TO_RETRY = "Press Book this class again. You won't be booked twice."

export function describeBookingProblem(error: Error): BookingProblem {
  if (error instanceof NetworkError) {
    return {
      kind: "message",
      title: "We couldn't reach the server, so your booking may not have gone through.",
      detail: SAFE_TO_RETRY,
    }
  }
  if (!(error instanceof ApiError)) return somethingWentWrong()

  switch (error.code) {
    case "SLOT_UNAVAILABLE":
      return { kind: "slot-taken", alternatives: slotAlternatives(error) }
    case "SLOT_NOT_BOOKABLE":
      return { kind: "slot-closed" }
    case "VALIDATION_ERROR": {
      const fields = fromRefusedFields(refusedFields(error))
      // A refusal of something the parent did not type is not theirs to put right.
      return firstInvalidField(fields) ? { kind: "fields", fields } : somethingWentWrong()
    }
    case "ALREADY_BOOKED":
      return {
        kind: "message",
        title: "You already have a trial class coming up.",
        detail:
          "Check your confirmation for the details. An email address can have one upcoming trial class at a time.",
      }
    case "BUSY":
      return { kind: "message", title: "We're busy right now.", detail: SAFE_TO_RETRY }
    // The key is kept per time, so this means an earlier attempt at this time went
    // through, and the email address has been changed since.
    case "IDEMPOTENCY_KEY_REUSED":
      return {
        kind: "message",
        title: "This time is already booked with the email address you entered first.",
        detail: "Change the email address back and press Book this class to see that booking.",
      }
    default:
      return somethingWentWrong()
  }
}

function somethingWentWrong(): BookingProblem {
  return {
    kind: "message",
    title: "Something went wrong on our side.",
    detail: SAFE_TO_RETRY,
  }
}
