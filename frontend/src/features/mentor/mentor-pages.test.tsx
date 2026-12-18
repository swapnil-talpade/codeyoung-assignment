import { act, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { MentorSchedule } from "@/api/types"
import { SCHEDULE_REFRESH_MS } from "@/features/mentor/queries"
import { errorResponse, heldAnswer, jsonResponse, mockApi } from "@/test/fetch-mock"
import { ananyaSchedule, emptySchedule } from "@/test/fixtures"
import { renderApp } from "@/test/render-app"

const MENTORS = {
  mentors: [
    { id: 1, name: "Rohan Mehta", timezone: "Asia/Kolkata" },
    { id: 4, name: "Ananya Iyer", timezone: "Asia/Kolkata" },
  ],
}

/** The list item for one day, found by its heading. */
function dayItem(date: string) {
  const heading = screen.getByRole("heading", { level: 2, name: date })
  const item = heading.closest("li")
  if (!item) throw new Error(`No day item for ${date}`)
  return item
}

async function openAnanya(schedule: MentorSchedule = ananyaSchedule()) {
  const api = mockApi({ "GET /api/mentors/4/bookings": jsonResponse(200, schedule) })
  const app = renderApp("/mentor/4")
  await screen.findByRole("heading", { level: 1, name: "Ananya Iyer's classes" })
  return { ...api, ...app }
}

describe("the mentor roster", () => {
  it("lists the mentors and opens one's classes", async () => {
    mockApi({
      "GET /api/mentors": jsonResponse(200, MENTORS),
      "GET /api/mentors/4/bookings": jsonResponse(200, ananyaSchedule()),
    })
    const { user } = renderApp("/mentor")

    await user.click(await screen.findByRole("link", { name: "Ananya Iyer" }))

    expect(
      await screen.findByRole("heading", { level: 1, name: "Ananya Iyer's classes" }),
    ).toHaveFocus()
  })

  it("says the list is loading until it arrives", async () => {
    const answer = heldAnswer(jsonResponse(200, MENTORS))
    mockApi({ "GET /api/mentors": answer.answer })
    renderApp("/mentor")

    expect(await screen.findByText("Loading mentors")).toBeInTheDocument()
    // The placeholder rows are for the eye only.
    expect(screen.queryByRole("list")).not.toBeInTheDocument()

    answer.release()

    expect(await screen.findByRole("link", { name: "Ananya Iyer" })).toBeInTheDocument()
    expect(screen.queryByText("Loading mentors")).not.toBeInTheDocument()
    expect(within(screen.getByRole("list", { name: "Mentors" })).getAllByRole("link")).toHaveLength(2)
  })

  it("offers to try again when the list cannot be loaded", async () => {
    mockApi({ "GET /api/mentors": errorResponse(500, "INTERNAL_ERROR", "Oops") })
    renderApp("/mentor")

    expect(
      await screen.findByText("We couldn't load the list of mentors just now."),
    ).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument()
  })
})

describe("a mentor's classes", () => {
  it("says the classes are loading, with the way back already there", async () => {
    const answer = heldAnswer(jsonResponse(200, ananyaSchedule()))
    mockApi({ "GET /api/mentors/4/bookings": answer.answer })
    renderApp("/mentor/4")

    // What a screen reader is told; on screen the title's place is held by a bar.
    const title = await screen.findByRole("heading", { level: 1, name: "Mentor classes" })
    expect(screen.getByRole("link", { name: "Choose another mentor" })).toBeInTheDocument()
    expect(screen.getByText("Loading classes")).toBeInTheDocument()
    expect(screen.queryByRole("list")).not.toBeInTheDocument()

    answer.release()

    expect(
      await screen.findByRole("heading", { level: 1, name: "Ananya Iyer's classes" }),
    ).toBe(title)
    expect(screen.queryByText("Loading classes")).not.toBeInTheDocument()
    expect(screen.getByRole("list", { name: "Your next two weeks" })).toBeInTheDocument()
  })

  it("shows the times in India time", async () => {
    await openAnanya()

    expect(screen.getByText("Times are in India time, IST (UTC+5:30).")).toBeInTheDocument()
    expect(document.title).toBe("Ananya Iyer's classes")
  })

  it("fills both seats on a full day", async () => {
    await openAnanya()
    const day = dayItem("Wednesday 17 March")

    expect(within(day).getByText("2 of 2, full")).toBeInTheDocument()
    expect(within(day).getByText("12:30 AM to 1:30 AM")).toBeInTheDocument()
    expect(within(day).getByText("Freya, grade 4")).toBeInTheDocument()
    expect(within(day).getByText("Parent: Imogen Clarke")).toBeInTheDocument()
    expect(
      within(day).getByText("Their time: Tuesday 16 March, 7:00 PM GMT (London)"),
    ).toBeInTheDocument()
    expect(within(day).getByText("Leo, grade 5")).toBeInTheDocument()
    expect(within(day).queryByText("Open seat")).not.toBeInTheDocument()
    expect(within(day).getByRole("link", { name: "Join class with Freya" })).toHaveAttribute(
      "href",
      "https://meet.codeyoung.example/trial/Rm7cJ1yQwE5nUb3G",
    )
  })

  it("shows an open seat beside a single class", async () => {
    await openAnanya()
    const day = dayItem("Thursday 18 March")

    expect(within(day).getByText("1 of 2")).toBeInTheDocument()
    expect(within(day).getByText("Nora")).toBeInTheDocument()
    expect(within(day).getByText("Open seat")).toBeInTheDocument()
  })

  it("marks a class that has ended as completed, without a join link", async () => {
    await openAnanya()
    const day = dayItem("Tuesday 16 March")

    expect(within(day).getByText("Completed")).toBeInTheDocument()
    expect(within(day).getByText("Maya, grade 6")).toBeInTheDocument()
    expect(within(day).queryByRole("link", { name: /Join class/ })).not.toBeInTheDocument()
  })

  it("keeps a day without classes to one line", async () => {
    await openAnanya()
    const day = dayItem("Friday 19 March")

    expect(within(day).getByText("No classes")).toBeInTheDocument()
    expect(within(day).queryByRole("list")).not.toBeInTheDocument()
  })

  it("never shows a parent's email address", async () => {
    await openAnanya()

    expect(screen.queryByText(/@/)).not.toBeInTheDocument()
  })

  it("says when nothing is booked yet", async () => {
    await openAnanya(emptySchedule())

    expect(screen.getByText("No trial classes booked yet.")).toBeInTheDocument()
    expect(screen.getByText("Times are in India time.")).toBeInTheDocument()
  })

  it("says when there is no such mentor", async () => {
    mockApi({ "GET /api/mentors/99/bookings": errorResponse(404, "MENTOR_NOT_FOUND", "Not found") })
    renderApp("/mentor/99")

    expect(
      await screen.findByRole("heading", { level: 1, name: "We can't find that mentor" }),
    ).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Choose from the list of mentors" })).toHaveAttribute(
      "href",
      "/mentor",
    )
  })

  it("treats an address that cannot be a mentor's as not found, without asking the server", async () => {
    const { fetchMock } = mockApi({})
    renderApp("/mentor/ananya")

    expect(
      screen.getByRole("heading", { level: 1, name: "We can't find that mentor" }),
    ).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("offers to try again when the classes cannot be loaded", async () => {
    mockApi({ "GET /api/mentors/4/bookings": errorResponse(503, "BUSY", "Busy") })
    renderApp("/mentor/4")

    expect(await screen.findByText("We couldn't load your classes just now.")).toBeInTheDocument()
  })
})

describe("a mentor's classes while the page stays open", () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it("picks up a new booking within 30 seconds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const withNewBooking = ananyaSchedule()
    const [friday] = withNewBooking.days.slice(-1)
    const [leo] = withNewBooking.days[1].bookings
    friday.bookings = [{ ...leo, child: { name: "Ivy", grade: 3 } }]
    friday.booked_count = 1

    mockApi({
      "GET /api/mentors/4/bookings": [
        jsonResponse(200, ananyaSchedule()),
        jsonResponse(200, withNewBooking),
      ],
    })
    renderApp("/mentor/4")
    await screen.findByRole("heading", { level: 1, name: "Ananya Iyer's classes" })
    expect(screen.queryByText("Ivy, grade 3")).not.toBeInTheDocument()

    await act(() => vi.advanceTimersByTimeAsync(SCHEDULE_REFRESH_MS))

    expect(await screen.findByText("Ivy, grade 3")).toBeInTheDocument()
  })
})
