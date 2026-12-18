/**
 * The two ways a request can fail. The server answered with an error (ApiError), or
 * no answer arrived at all (NetworkError). Only the second leaves the outcome unknown.
 */

import type { Slot } from "@/api/types"

/** The codes backend/app/api/errors.py sends, plus one for an answer that is not the envelope. */
export type ErrorCode =
  | "VALIDATION_ERROR"
  | "SLOT_NOT_BOOKABLE"
  | "SLOT_UNAVAILABLE"
  | "ALREADY_BOOKED"
  | "IDEMPOTENCY_KEY_REUSED"
  | "BOOKING_NOT_FOUND"
  | "MENTOR_NOT_FOUND"
  | "BUSY"
  | "INTERNAL_ERROR"
  | "UNEXPECTED_RESPONSE"

export class ApiError extends Error {
  override readonly name = "ApiError"
  readonly status: number
  /** Kept as a string: a code this client does not know yet must still be an ApiError. */
  readonly code: ErrorCode | (string & {})
  readonly details: Record<string, unknown>

  constructor(status: number, code: string, message: string, details: Record<string, unknown>) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

export class NetworkError extends Error {
  override readonly name = "NetworkError"
}

export interface FieldProblem {
  /** A path into the request, such as "parent.email". */
  field: string
  message: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/** The fields a VALIDATION_ERROR names, each with the server's message. */
export function fieldProblems(error: ApiError): FieldProblem[] {
  const fields = error.details.fields
  if (!Array.isArray(fields)) return []
  return fields.filter(
    (item): item is FieldProblem =>
      isRecord(item) && typeof item.field === "string" && typeof item.message === "string",
  )
}

/** The open slots nearest the one a SLOT_UNAVAILABLE refused, nearest first. */
export function slotAlternatives(error: ApiError): Slot[] {
  const alternatives = error.details.alternatives
  return Array.isArray(alternatives) ? (alternatives as Slot[]) : []
}

/** True when the server could not load the time zone the slots were asked for in. */
export function isZoneRejection(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.code === "VALIDATION_ERROR" &&
    fieldProblems(error).some((problem) => problem.field === "tz")
  )
}

/** Parses the error envelope, {"error": {"code", "message", "details"}}. */
export function toApiError(status: number, body: unknown): ApiError {
  const envelope = isRecord(body) ? body.error : undefined
  if (isRecord(envelope) && typeof envelope.code === "string") {
    const message = typeof envelope.message === "string" ? envelope.message : ""
    const details = isRecord(envelope.details) ? envelope.details : {}
    return new ApiError(status, envelope.code, message, details)
  }
  return new ApiError(status, "UNEXPECTED_RESPONSE", "The server sent an unexpected response.", {})
}
