import { describe, expect, it } from "vitest"

import { createBooking, getBooking, getMentorSchedule, getSlots } from "@/api/client"
import {
  ApiError,
  isZoneRejection,
  refusedFields,
  NetworkError,
  slotAlternatives,
} from "@/api/errors"
import type { BookingRequest } from "@/api/types"
import { errorResponse, jsonResponse, mockApi, networkFailure } from "@/test/fetch-mock"
import { ananyaSchedule, booking, newYorkSlots, slot } from "@/test/fixtures"

const request: BookingRequest = {
  start_utc: "2027-03-16T21:00:00Z",
  parent: { name: "Dana Whitfield", email: "dana@example.com", timezone: "America/New_York" },
  child: { name: "Leo", grade: 5 },
}

async function caught(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise
  } catch (error) {
    return error
  }
  throw new Error("Expected the request to fail")
}

describe("successful requests", () => {
  it("asks for slots in the parent's zone", async () => {
    const { requests } = mockApi({ "GET /api/slots": jsonResponse(200, newYorkSlots()) })

    const slots = await getSlots("America/New_York")

    expect(slots.days).toHaveLength(4)
    expect(requests[0].url.searchParams.get("tz")).toBe("America/New_York")
  })

  it("posts a booking with its idempotency key", async () => {
    const { requests } = mockApi({ "POST /api/bookings": jsonResponse(201, booking()) })

    const created = await createBooking(request, "key-0001-abcd")

    expect(created.id).toBe("bk_9f3KqT7xLm2VbN4c")
    expect(requests[0].headers.get("Idempotency-Key")).toBe("key-0001-abcd")
    expect(requests[0].headers.get("Content-Type")).toBe("application/json")
    expect(requests[0].body).toEqual(request)
  })

  it("treats a replayed booking (200) like a new one", async () => {
    mockApi({ "POST /api/bookings": jsonResponse(200, booking()) })
    await expect(createBooking(request, "key-0001-abcd")).resolves.toEqual(booking())
  })

  it("fetches a booking and a mentor's schedule by id", async () => {
    mockApi({
      "GET /api/bookings/bk_9f3KqT7xLm2VbN4c": jsonResponse(200, booking()),
      "GET /api/mentors/4/bookings": jsonResponse(200, ananyaSchedule()),
    })
    await expect(getBooking("bk_9f3KqT7xLm2VbN4c")).resolves.toEqual(booking())
    await expect(getMentorSchedule(4)).resolves.toEqual(ananyaSchedule())
  })
})

describe("error answers", () => {
  it.each([
    [422, "VALIDATION_ERROR"],
    [422, "SLOT_NOT_BOOKABLE"],
    [409, "SLOT_UNAVAILABLE"],
    [409, "ALREADY_BOOKED"],
    [422, "IDEMPOTENCY_KEY_REUSED"],
    [404, "BOOKING_NOT_FOUND"],
    [404, "MENTOR_NOT_FOUND"],
    [503, "BUSY"],
    [500, "INTERNAL_ERROR"],
  ])("turns %i %s into an ApiError with that code", async (status, code) => {
    mockApi({ "POST /api/bookings": errorResponse(status, code, "A message for the parent.") })

    const error = await caught(createBooking(request, "key-0001-abcd"))

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status, code, message: "A message for the parent." })
  })

  it("reads the field paths of a validation error", async () => {
    mockApi({
      "POST /api/bookings": errorResponse(422, "VALIDATION_ERROR", "Check the fields.", {
        fields: [{ field: "parent.email", message: "Not a valid email address." }, "not a field"],
      }),
    })

    const error = await caught(createBooking(request, "key-0001-abcd"))

    expect(error instanceof ApiError && refusedFields(error)).toEqual(["parent.email"])
  })

  it("reads the alternatives of an unavailable slot", async () => {
    const alternative = slot("2027-03-16T18:00:00-04:00", "EDT")
    mockApi({
      "POST /api/bookings": errorResponse(409, "SLOT_UNAVAILABLE", "Just taken.", {
        requested_start_utc: request.start_utc,
        alternatives: [alternative],
      }),
    })

    const error = await caught(createBooking(request, "key-0001-abcd"))

    expect(error instanceof ApiError && slotAlternatives(error)).toEqual([alternative])
  })

  it("recognises a rejected time zone", async () => {
    mockApi({
      "GET /api/slots": errorResponse(422, "VALIDATION_ERROR", "Check the fields.", {
        fields: [{ field: "tz", message: "Unknown time zone 'Mars/Olympus'." }],
      }),
    })

    const error = await caught(getSlots("Mars/Olympus"))

    expect(isZoneRejection(error)).toBe(true)
  })

  it("keeps an answer that is not the error envelope as an ApiError", async () => {
    mockApi({ "GET /api/bookings/bk_x": new Response("Bad gateway", { status: 502 }) })

    const error = await caught(getBooking("bk_x"))

    expect(error).toMatchObject({ status: 502, code: "UNEXPECTED_RESPONSE" })
  })
})

describe("network failures", () => {
  it("reports a request that never reached the server as a NetworkError", async () => {
    mockApi({ "POST /api/bookings": networkFailure() })

    const error = await caught(createBooking(request, "key-0001-abcd"))

    expect(error).toBeInstanceOf(NetworkError)
  })

  it("gives every request a time limit, and still lets the caller cancel", async () => {
    const { fetchMock } = mockApi({ "GET /api/slots": jsonResponse(200, newYorkSlots()) })
    const caller = new AbortController()

    await getSlots("America/New_York", caller.signal)

    const sent = fetchMock.mock.calls[0][1]?.signal
    expect(sent).toBeInstanceOf(AbortSignal)
    expect(sent).not.toBe(caller.signal)
    expect(sent?.aborted).toBe(false)
    caller.abort()
    expect(sent?.aborted).toBe(true)
  })

  it("reports running out of time like a lost request", async () => {
    // Thrown, not passed as an answer: jsdom's DOMException is not an instance of Error.
    const { fetchMock } = mockApi({
      "POST /api/bookings": () => {
        throw new DOMException("The operation timed out.", "TimeoutError")
      },
    })

    const error = await caught(createBooking(request, "key-0001-abcd"))

    expect(error).toBeInstanceOf(NetworkError)
    expect(fetchMock.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal)
  })

  it("lets a cancelled request pass through as an abort, not a failure", async () => {
    mockApi({
      "GET /api/slots": () => {
        throw new DOMException("The operation was aborted.", "AbortError")
      },
    })

    const error = await caught(getSlots("America/New_York"))

    expect(error).toMatchObject({ name: "AbortError" })
    expect(error).not.toBeInstanceOf(NetworkError)
  })
})
