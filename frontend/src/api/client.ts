import { NetworkError, toApiError } from "@/api/errors"
import type {
  Booking,
  BookingRequest,
  MentorSchedule,
  MentorsResponse,
  SlotsResponse,
} from "@/api/types"

/** Relative, so the Vite dev server can forward it to the backend. */
const BASE_PATH = "/api"

/**
 * How long a request may take before it is given up on. The server answers in well under
 * a second, so one that takes this long has hung, and the page should say so, not wait.
 */
const REQUEST_TIMEOUT_MS = 15_000

interface RequestOptions {
  method?: "GET" | "POST"
  headers?: Record<string, string>
  body?: string
  signal?: AbortSignal
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json()
  } catch {
    return undefined
  }
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { signal: cancelled, ...init } = options
  const timeLimit = AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  let response: Response
  try {
    response = await fetch(`${BASE_PATH}${path}`, {
      ...init,
      headers: { Accept: "application/json", ...init.headers },
      signal: cancelled ? AbortSignal.any([cancelled, timeLimit]) : timeLimit,
    })
  } catch (cause) {
    // A cancelled query is not a failure, so its abort passes through unchanged. Running
    // out of time is a TimeoutError, and is reported like any other lost request.
    if (cause instanceof DOMException && cause.name === "AbortError") throw cause
    throw new NetworkError("The request did not reach the server.", { cause })
  }
  const body = await readJson(response)
  if (response.ok && body !== undefined) return body as T
  throw toApiError(response.status, body)
}

export function getSlots(timezone: string, signal?: AbortSignal): Promise<SlotsResponse> {
  return request(`/slots?${new URLSearchParams({ tz: timezone })}`, { signal })
}

/**
 * Sends the same idempotency key on every attempt at one slot, so a retry after a lost
 * response, or after the time limit, returns the original booking (200) instead of
 * booking twice.
 */
export function createBooking(booking: BookingRequest, idempotencyKey: string): Promise<Booking> {
  return request("/bookings", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(booking),
  })
}

export function getBooking(id: string, signal?: AbortSignal): Promise<Booking> {
  return request(`/bookings/${encodeURIComponent(id)}`, { signal })
}

export function getMentors(signal?: AbortSignal): Promise<MentorsResponse> {
  return request("/mentors", { signal })
}

export function getMentorSchedule(mentorId: number, signal?: AbortSignal): Promise<MentorSchedule> {
  return request(`/mentors/${mentorId}/bookings`, { signal })
}
