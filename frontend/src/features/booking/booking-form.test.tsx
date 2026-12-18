import { screen, within } from "@testing-library/react"
import type { UserEvent } from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import type { SlotsResponse } from "@/api/types"
import {
  errorResponse,
  jsonResponse,
  mockApi,
  networkFailure,
  type RecordedRequest,
} from "@/test/fetch-mock"
import { booking, newYorkSlots } from "@/test/fixtures"
import { renderApp } from "@/test/render-app"

const FIVE_PM = "2027-03-16T21:00:00Z"
const SIX_PM = "2027-03-16T22:00:00Z"
const THURSDAY_NINE_AM = "2027-03-18T13:00:00Z"

function slotAt(startUtc: string) {
  const found = newYorkSlots()
    .days.flatMap((d) => d.slots)
    .find((s) => s.start_utc === startUtc)
  if (!found) throw new Error(`No slot at ${startUtc}`)
  return found
}

/** The same fortnight after someone else booked the last seat at `startUtc`. */
function withFull(startUtc: string): SlotsResponse {
  const slots = newYorkSlots()
  return {
    ...slots,
    days: slots.days.map((d) => {
      const daySlots = d.slots.map((s) => (s.start_utc === startUtc ? { ...s, status: "full" as const } : s))
      return { ...d, slots: daySlots, available_count: daySlots.filter((s) => s.status === "available").length }
    }),
  }
}

function posts(requests: RecordedRequest[]) {
  return requests.filter((request) => request.method === "POST")
}

function keyOf(request: RecordedRequest) {
  return request.headers.get("Idempotency-Key")
}

async function chooseTime(user: UserEvent, name: string) {
  await user.click(within(screen.getByRole("tabpanel")).getByRole("button", { name }))
}

async function openAndChooseFivePm() {
  const app = renderApp("/?tz=America/New_York")
  await screen.findByRole("tabpanel")
  await chooseTime(app.user, "5:00 PM")
  return app
}

async function fillDetails(user: UserEvent, email = "dana@example.com") {
  await user.type(screen.getByLabelText("Your name"), "Dana Whitfield")
  await user.type(screen.getByLabelText("Your email"), email)
  await user.type(screen.getByLabelText("Your child's name"), "Leo")
  await user.type(screen.getByLabelText("Grade (optional)"), "5")
}

function bookButton() {
  return screen.getByRole("button", { name: "Book this class" })
}

async function expectConfirmation() {
  expect(
    await screen.findByRole("heading", { level: 1, name: "Leo's class is booked" }),
  ).toBeInTheDocument()
}

describe("booking a class", () => {
  it("books the chosen time and opens the confirmation with the booking already loaded", async () => {
    const { requests } = mockApi({
      "GET /api/slots": jsonResponse(200, newYorkSlots()),
      "POST /api/bookings": jsonResponse(201, booking()),
    })
    const { user, router } = await openAndChooseFivePm()
    await fillDetails(user)
    await user.click(bookButton())

    await expectConfirmation()
    expect(router.state.location.pathname).toBe("/bookings/bk_9f3KqT7xLm2VbN4c")
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus()

    const [post] = posts(requests)
    expect(post.body).toEqual({
      start_utc: FIVE_PM,
      parent: { name: "Dana Whitfield", email: "dana@example.com", timezone: "America/New_York" },
      child: { name: "Leo", grade: 5 },
    })
    expect(keyOf(post)).toMatch(/^[A-Za-z0-9_-]{8,128}$/)
    // The confirmation used the booking it was handed instead of fetching it again.
    expect(requests.filter((r) => r.url.pathname.startsWith("/api/bookings/"))).toHaveLength(0)
  })

  it("checks the details before sending, says what to fix beside each field, and sends nothing", async () => {
    const { requests } = mockApi({ "GET /api/slots": jsonResponse(200, newYorkSlots()) })
    const { user } = await openAndChooseFivePm()
    await user.type(screen.getByLabelText("Your email"), "dana@example")
    await user.type(screen.getByLabelText("Grade (optional)"), "13")
    await user.click(bookButton())

    const name = screen.getByLabelText("Your name")
    expect(name).toHaveFocus()
    expect(name).toHaveAccessibleDescription("Enter your name.")
    expect(screen.getByLabelText("Your email")).toHaveAccessibleDescription(
      "Enter an email address like name@example.com.",
    )
    expect(screen.getByLabelText("Your child's name")).toHaveAccessibleDescription(
      "Enter your child's name.",
    )
    expect(screen.getByLabelText("Grade (optional)")).toHaveAccessibleDescription(
      "A number from 1 to 12. Enter a grade from 1 to 12, or leave it empty.",
    )
    expect(posts(requests)).toHaveLength(0)

    await user.type(name, "Dana")
    expect(name).not.toHaveAttribute("aria-invalid")
    expect(name).not.toHaveAccessibleDescription()
  })

  it("shows the server's objection beside the field it is about", async () => {
    mockApi({
      "GET /api/slots": jsonResponse(200, newYorkSlots()),
      "POST /api/bookings": errorResponse(422, "VALIDATION_ERROR", "Invalid request", {
        fields: [{ field: "parent.email", message: "The domain example.invalid does not exist." }],
      }),
    })
    const { user } = await openAndChooseFivePm()
    await fillDetails(user, "dana@example.invalid")
    await user.click(bookButton())

    const email = screen.getByLabelText("Your email")
    expect(await screen.findByText("The domain example.invalid does not exist.")).toBeInTheDocument()
    expect(email).toHaveAccessibleDescription("The domain example.invalid does not exist.")
    expect(email).toHaveFocus()

    await user.clear(email)
    expect(screen.queryByText("The domain example.invalid does not exist.")).not.toBeInTheDocument()
  })

  it("offers the nearest open times when the time is taken, and books one in a single step", async () => {
    const sixPm = slotAt(SIX_PM)
    const thursday = slotAt(THURSDAY_NINE_AM)
    const { requests } = mockApi({
      "GET /api/slots": [jsonResponse(200, newYorkSlots()), jsonResponse(200, withFull(FIVE_PM))],
      "POST /api/bookings": [
        errorResponse(409, "SLOT_UNAVAILABLE", "That time was just taken.", {
          requested_start_utc: FIVE_PM,
          alternatives: [sixPm, thursday],
        }),
        jsonResponse(201, booking({ start_utc: SIX_PM })),
      ],
    })
    const { user } = await openAndChooseFivePm()
    await fillDetails(user)
    await user.click(bookButton())

    expect(await screen.findByText("5:00 PM on Tuesday 16 March was just taken.")).toBeInTheDocument()
    expect(document.activeElement).toHaveTextContent("was just taken")
    expect(screen.queryByRole("button", { name: "Book this class" })).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Book 9:00 AM on Thursday 18 March" })).toBeInTheDocument()
    // Everything typed is still there.
    expect(screen.getByLabelText("Your name")).toHaveValue("Dana Whitfield")
    expect(screen.getByLabelText("Your email")).toHaveValue("dana@example.com")

    await user.click(screen.getByRole("button", { name: "Book 6:00 PM" }))

    await expectConfirmation()
    const [first, second] = posts(requests)
    expect(second.body).toEqual({ ...(first.body as object), start_utc: SIX_PM })
    expect(keyOf(second)).not.toBe(keyOf(first))
    // The times were reloaded once the server said the list was out of date.
    expect(requests.filter((r) => r.url.pathname === "/api/slots")).toHaveLength(2)
  })

  it("sends the same key again after a network failure, so a retry cannot book twice", async () => {
    const { requests } = mockApi({
      "GET /api/slots": jsonResponse(200, newYorkSlots()),
      "POST /api/bookings": [networkFailure(), jsonResponse(200, booking())],
    })
    const { user } = await openAndChooseFivePm()
    await fillDetails(user)
    await user.click(bookButton())

    expect(
      await screen.findByText("We couldn't reach the server, so your booking may not have gone through."),
    ).toBeInTheDocument()
    expect(screen.getByText("Press Book this class again. You won't be booked twice.")).toBeInTheDocument()

    await user.click(bookButton())

    await expectConfirmation()
    const [first, second] = posts(requests)
    expect(keyOf(second)).toBe(keyOf(first))
  })

  it("uses a new key for a different time, and the first key again on going back to it", async () => {
    const { requests } = mockApi({
      "GET /api/slots": jsonResponse(200, newYorkSlots()),
      "POST /api/bookings": [
        errorResponse(503, "BUSY", "Busy"),
        errorResponse(503, "BUSY", "Busy"),
        jsonResponse(201, booking()),
      ],
    })
    const { user } = await openAndChooseFivePm()
    await fillDetails(user)
    await user.click(bookButton())
    expect(await screen.findByText("We're busy right now.")).toBeInTheDocument()

    await chooseTime(user, "6:00 PM")
    await user.click(bookButton())
    expect(await screen.findByText("We're busy right now.")).toBeInTheDocument()

    await chooseTime(user, "5:00 PM")
    await user.click(bookButton())
    await expectConfirmation()

    const [fivePm, sixPm, fivePmAgain] = posts(requests)
    expect(sixPm.body).toMatchObject({ start_utc: SIX_PM })
    expect(keyOf(sixPm)).not.toBe(keyOf(fivePm))
    expect(keyOf(fivePmAgain)).toBe(keyOf(fivePm))
  })

  it("disables the button while the booking is being made", async () => {
    let release: (response: Response) => void = () => {}
    const held = new Promise<Response>((resolve) => {
      release = resolve
    })
    mockApi({
      "GET /api/slots": jsonResponse(200, newYorkSlots()),
      "POST /api/bookings": () => held,
    })
    const { user } = await openAndChooseFivePm()
    await fillDetails(user)
    await user.click(bookButton())

    expect(await screen.findByRole("button", { name: "Booking this class…" })).toBeDisabled()

    release(jsonResponse(201, booking()))
    await expectConfirmation()
  })

  it("says when the parent already has a class coming up", async () => {
    mockApi({
      "GET /api/slots": jsonResponse(200, newYorkSlots()),
      "POST /api/bookings": errorResponse(409, "ALREADY_BOOKED", "Already booked"),
    })
    const { user } = await openAndChooseFivePm()
    await fillDetails(user)
    await user.click(bookButton())

    const title = await screen.findByText("You already have a trial class coming up.")
    expect(title.closest("[role=alert]")).toHaveTextContent(
      "Check your confirmation for the details.",
    )
  })

  it("reloads the times when the chosen one can no longer be booked", async () => {
    const { requests } = mockApi({
      "GET /api/slots": jsonResponse(200, newYorkSlots()),
      "POST /api/bookings": errorResponse(422, "SLOT_NOT_BOOKABLE", "Too soon", {
        reason: "too_soon",
      }),
    })
    const { user } = await openAndChooseFivePm()
    await fillDetails(user)
    await user.click(bookButton())

    expect(await screen.findByText("That time can no longer be booked.")).toBeInTheDocument()
    expect(requests.filter((r) => r.url.pathname === "/api/slots")).toHaveLength(2)

    await user.click(screen.getByRole("button", { name: "Choose another time" }))
    expect(within(screen.getByRole("tabpanel")).getByRole("button", { name: "5:00 PM" })).toHaveFocus()
  })

  it("explains a retry with a changed email after an earlier attempt went through", async () => {
    const { requests } = mockApi({
      "GET /api/slots": jsonResponse(200, newYorkSlots()),
      "POST /api/bookings": [
        networkFailure(),
        errorResponse(422, "IDEMPOTENCY_KEY_REUSED", "Key reused"),
      ],
    })
    const { user } = await openAndChooseFivePm()
    await fillDetails(user, "dana@exmaple.com")
    await user.click(bookButton())
    await screen.findByText(/We couldn't reach the server/)

    const email = screen.getByLabelText("Your email")
    await user.clear(email)
    await user.type(email, "dana@example.com")
    await user.click(bookButton())

    expect(
      await screen.findByText("This time is already booked with the email address you entered first."),
    ).toBeInTheDocument()
    const [first, second] = posts(requests)
    expect(keyOf(second)).toBe(keyOf(first))
  })

  it("explains an unexpected failure in plain words", async () => {
    mockApi({
      "GET /api/slots": jsonResponse(200, newYorkSlots()),
      "POST /api/bookings": errorResponse(500, "INTERNAL_ERROR", "Traceback…"),
    })
    const { user } = await openAndChooseFivePm()
    await fillDetails(user)
    await user.click(bookButton())

    expect(await screen.findByText("Something went wrong on our side.")).toBeInTheDocument()
    expect(screen.queryByText("Traceback…")).not.toBeInTheDocument()
  })
})
