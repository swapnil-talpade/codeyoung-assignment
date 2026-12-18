import { cleanup, screen, waitFor, within } from "@testing-library/react"
import type { UserEvent } from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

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
    expect(screen.queryByText("Your first try at booking had gone through.")).not.toBeInTheDocument()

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

  it("says in its own words what to fix beside a field the server refused", async () => {
    const serverWording = "value is not a valid email address: An email address cannot have two periods in a row."
    mockApi({
      "GET /api/slots": jsonResponse(200, newYorkSlots()),
      "POST /api/bookings": errorResponse(422, "VALIDATION_ERROR", "Invalid request", {
        fields: [{ field: "parent.email", message: serverWording }],
      }),
    })
    const { user } = await openAndChooseFivePm()
    await fillDetails(user, "dana@example..com")
    await user.click(bookButton())

    const ownWording = "Check your email address. It should look like name@example.com."
    const email = screen.getByLabelText("Your email")
    expect(await screen.findByText(ownWording)).toBeInTheDocument()
    expect(email).toHaveAccessibleDescription(ownWording)
    expect(email).toHaveFocus()
    expect(screen.queryByText(serverWording)).not.toBeInTheDocument()

    await user.clear(email)
    expect(screen.queryByText(ownWording)).not.toBeInTheDocument()
  })

  it("keeps a refusal of something the parent did not type out of sight", async () => {
    mockApi({
      "GET /api/slots": jsonResponse(200, newYorkSlots()),
      "POST /api/bookings": errorResponse(422, "VALIDATION_ERROR", "Invalid request", {
        fields: [{ field: "start_utc", message: "Input should be a valid datetime" }],
      }),
    })
    const { user } = await openAndChooseFivePm()
    await fillDetails(user)
    await user.click(bookButton())

    expect(await screen.findByText("Something went wrong on our side.")).toBeInTheDocument()
    expect(screen.queryByText("Input should be a valid datetime")).not.toBeInTheDocument()
  })

  it("lets a time be chosen where the browser has no crypto.randomUUID", async () => {
    // Browsers leave it out on a plain http:// address that is not localhost.
    vi.stubGlobal("crypto", { getRandomValues: crypto.getRandomValues.bind(crypto) })
    const { requests } = mockApi({
      "GET /api/slots": jsonResponse(200, newYorkSlots()),
      "POST /api/bookings": jsonResponse(201, booking()),
    })
    const { user } = await openAndChooseFivePm()
    await fillDetails(user)
    await user.click(bookButton())

    await expectConfirmation()
    expect(keyOf(posts(requests)[0])).toMatch(/^[0-9a-f]{32}$/)
  })

  it("does not cut a long email address short", async () => {
    mockApi({ "GET /api/slots": jsonResponse(200, newYorkSlots()) })
    const { user } = await openAndChooseFivePm()
    const long = `${"a".repeat(90)}@example.com`
    await user.type(screen.getByLabelText("Your email"), long)
    expect(screen.getByLabelText("Your email")).toHaveValue(long)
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
    const { requests } = mockApi({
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
    // With no earlier try left unanswered, there is nothing to look for.
    expect(posts(requests)).toHaveLength(1)
  })

  it("finds the booking again when a try that seemed to fail had gone through", async () => {
    const { requests } = mockApi({
      "GET /api/slots": jsonResponse(200, newYorkSlots()),
      "POST /api/bookings": [
        networkFailure(), // booked 5:00 PM, but the answer was lost
        errorResponse(409, "ALREADY_BOOKED", "Already booked"),
        jsonResponse(200, booking()),
      ],
    })
    const { user, router } = await openAndChooseFivePm()
    await fillDetails(user)
    await user.click(bookButton())
    await screen.findByText(/We couldn't reach the server/)

    // Instead of pressing Book again, the parent tries another time.
    await chooseTime(user, "6:00 PM")
    await user.click(bookButton())

    await expectConfirmation()
    expect(router.state.location.pathname).toBe("/bookings/bk_9f3KqT7xLm2VbN4c")
    expect(screen.getByText("Your first try at booking had gone through.")).toBeInTheDocument()
    const [fivePm, sixPm, fivePmAgain] = posts(requests)
    expect(sixPm.body).toMatchObject({ start_utc: SIX_PM })
    expect(keyOf(sixPm)).not.toBe(keyOf(fivePm))
    expect(fivePmAgain.body).toEqual(fivePm.body)
    expect(keyOf(fivePmAgain)).toBe(keyOf(fivePm))
  })

  it("finds the booking again after the page is reloaded", async () => {
    const lost = mockApi({
      "GET /api/slots": jsonResponse(200, newYorkSlots()),
      "POST /api/bookings": networkFailure(),
    })
    const first = await openAndChooseFivePm()
    await fillDetails(first.user)
    await first.user.click(bookButton())
    await screen.findByText(/We couldn't reach the server/)
    const lostKey = keyOf(posts(lost.requests)[0])

    // A reload: a new page with an empty form, in the same tab.
    cleanup()
    const { requests } = mockApi({
      "GET /api/slots": jsonResponse(200, newYorkSlots()),
      "POST /api/bookings": [
        errorResponse(409, "ALREADY_BOOKED", "Already booked"),
        jsonResponse(200, booking()),
      ],
    })
    const { user } = await openAndChooseFivePm()
    await fillDetails(user)
    await user.click(bookButton())

    await expectConfirmation()
    expect(screen.getByText("Your first try at booking had gone through.")).toBeInTheDocument()
    const [fresh, replay] = posts(requests)
    expect(keyOf(fresh)).not.toBe(lostKey)
    expect(keyOf(replay)).toBe(lostKey)
    expect(replay.body).toMatchObject({ start_utc: FIVE_PM })
  })

  it("finds the booking again when two tries in a row got no answer", async () => {
    const { requests } = mockApi({
      "GET /api/slots": jsonResponse(200, newYorkSlots()),
      "POST /api/bookings": [
        networkFailure(), // booked 5:00 PM, but the answer was lost
        networkFailure(), // 6:00 PM never reached the server
        errorResponse(409, "ALREADY_BOOKED", "Already booked"),
        jsonResponse(200, booking()),
      ],
    })
    const { user } = await openAndChooseFivePm()
    await fillDetails(user)
    await user.click(bookButton())
    await screen.findByText(/We couldn't reach the server/)
    await chooseTime(user, "6:00 PM")
    await user.click(bookButton())
    await waitFor(() => expect(posts(requests)).toHaveLength(2))
    await screen.findByText(/We couldn't reach the server/)

    await user.click(bookButton())

    await expectConfirmation()
    const [fivePm, , sixPmAgain, fivePmAgain] = posts(requests)
    expect(sixPmAgain.body).toMatchObject({ start_utc: SIX_PM })
    expect(fivePmAgain.body).toMatchObject({ start_utc: FIVE_PM })
    expect(keyOf(fivePmAgain)).toBe(keyOf(fivePm))
  })

  it("finds the booking again when the first try was answered by something other than the server", async () => {
    const { requests } = mockApi({
      "GET /api/slots": jsonResponse(200, newYorkSlots()),
      "POST /api/bookings": [
        new Response("Bad Gateway", { status: 502 }), // a proxy gave up; the server had booked
        errorResponse(409, "ALREADY_BOOKED", "Already booked"),
        jsonResponse(200, booking()),
      ],
    })
    const { user } = await openAndChooseFivePm()
    await fillDetails(user)
    await user.click(bookButton())
    await screen.findByText("Something went wrong on our side.")

    await chooseTime(user, "6:00 PM")
    await user.click(bookButton())

    await expectConfirmation()
    const [fivePm, , fivePmAgain] = posts(requests)
    expect(keyOf(fivePmAgain)).toBe(keyOf(fivePm))
  })

  it("finds the booking again when the page was reloaded before any answer came", async () => {
    const waiting = mockApi({
      "GET /api/slots": jsonResponse(200, newYorkSlots()),
      "POST /api/bookings": () => new Promise<Response>(() => {}), // never answered
    })
    const first = await openAndChooseFivePm()
    await fillDetails(first.user)
    await first.user.click(bookButton())
    await waitFor(() => expect(posts(waiting.requests)).toHaveLength(1))
    const hungKey = keyOf(posts(waiting.requests)[0])

    cleanup() // the reload
    const { requests } = mockApi({
      "GET /api/slots": jsonResponse(200, newYorkSlots()),
      "POST /api/bookings": [
        errorResponse(409, "ALREADY_BOOKED", "Already booked"),
        jsonResponse(200, booking()),
      ],
    })
    const { user } = await openAndChooseFivePm()
    await fillDetails(user)
    await user.click(bookButton())

    await expectConfirmation()
    expect(keyOf(posts(requests)[1])).toBe(hungKey)
  })

  it("says already booked when the earlier try had not gone through either", async () => {
    const { requests } = mockApi({
      "GET /api/slots": jsonResponse(200, newYorkSlots()),
      "POST /api/bookings": [networkFailure(), errorResponse(409, "ALREADY_BOOKED", "Already booked")],
    })
    const { user } = await openAndChooseFivePm()
    await fillDetails(user)
    await user.click(bookButton())
    await screen.findByText(/We couldn't reach the server/)

    await chooseTime(user, "6:00 PM")
    await user.click(bookButton())

    expect(await screen.findByText("You already have a trial class coming up.")).toBeInTheDocument()
    expect(posts(requests)).toHaveLength(3)

    // That settled what became of the first try, so it is not asked about again.
    await user.click(bookButton())
    await waitFor(() => expect(posts(requests)).toHaveLength(4))
    expect(await screen.findByText("You already have a trial class coming up.")).toBeInTheDocument()
    expect(posts(requests)).toHaveLength(4)
  })

  it("does not repeat a try that has just been refused", async () => {
    const { requests } = mockApi({
      "GET /api/slots": jsonResponse(200, newYorkSlots()),
      "POST /api/bookings": [networkFailure(), errorResponse(409, "ALREADY_BOOKED", "Already booked")],
    })
    const { user } = await openAndChooseFivePm()
    await fillDetails(user)
    await user.click(bookButton())
    await screen.findByText(/We couldn't reach the server/)

    // The same time again, so the same key: the refusal is the answer to the first try.
    await user.click(bookButton())

    expect(await screen.findByText("You already have a trial class coming up.")).toBeInTheDocument()
    const [first, second] = posts(requests)
    expect(keyOf(second)).toBe(keyOf(first))
    expect(posts(requests)).toHaveLength(2)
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
