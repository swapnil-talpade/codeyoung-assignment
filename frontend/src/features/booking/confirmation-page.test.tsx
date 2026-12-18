import { isInaccessible, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { errorResponse, heldAnswer, jsonResponse, mockApi } from "@/test/fetch-mock"
import { booking } from "@/test/fixtures"
import { renderApp } from "@/test/render-app"

const PATH = "/bookings/bk_9f3KqT7xLm2VbN4c"
const LINK = "https://meet.codeyoung.example/trial/Qm7TzR4kWc9LpX2a"

describe("the confirmation page", () => {
  it("loads the booking from its address alone and shows it in the parent's time", async () => {
    const { requests } = mockApi({
      "GET /api/bookings/bk_9f3KqT7xLm2VbN4c": jsonResponse(200, booking()),
    })
    renderApp(PATH)

    expect(
      await screen.findByRole("heading", { level: 1, name: "Leo's class is booked" }),
    ).toBeInTheDocument()
    expect(document.title).toBe("Leo's class is booked")
    expect(requests).toHaveLength(1)

    expect(screen.getByText("Confirmed")).toBeInTheDocument()
    expect(screen.getByText("Tuesday 16 March")).toBeInTheDocument()
    expect(screen.getByText("5:00 PM to 6:00 PM")).toBeInTheDocument()
    expect(screen.getByText("New York time, EDT (UTC−4)")).toBeInTheDocument()
    expect(screen.getByText("Leo's mentor is Ananya Iyer.")).toBeInTheDocument()
    expect(screen.getByText("Teaches Scratch and Python to ages 8 to 14.")).toBeInTheDocument()
    expect(
      screen.getByText("For Ananya in India, this is 2:30 AM on Wednesday 17 March."),
    ).toBeInTheDocument()
    expect(screen.getByText(LINK)).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Open class link" })).toHaveAttribute("href", LINK)
  })

  it("says the booking is loading, and keeps the same title for it when it arrives", async () => {
    const answer = heldAnswer(jsonResponse(200, booking()))
    mockApi({ "GET /api/bookings/bk_9f3KqT7xLm2VbN4c": answer.answer })
    renderApp(PATH)

    // What a screen reader is told; on screen the title's place is held by a bar.
    const title = await screen.findByRole("heading", { level: 1, name: "Your trial class" })
    expect(screen.getByText("Loading your booking")).toBeInTheDocument()
    // The placeholder sheet already says "Class link", but only to the eye.
    expect(isInaccessible(screen.getByText("Class link"))).toBe(true)

    answer.release()

    expect(
      await screen.findByRole("heading", { level: 1, name: "Leo's class is booked" }),
    ).toBe(title)
    expect(screen.queryByText("Loading your booking")).not.toBeInTheDocument()
    expect(screen.getByRole("heading", { level: 2, name: "Class link" })).toBeInTheDocument()
  })

  it("copies the class link and says so", async () => {
    mockApi({ "GET /api/bookings/bk_9f3KqT7xLm2VbN4c": jsonResponse(200, booking()) })
    const { user } = renderApp(PATH)

    await user.click(await screen.findByRole("button", { name: "Copy link" }))

    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument()
    await expect(navigator.clipboard.readText()).resolves.toBe(LINK)
  })

  it("shows a class that has ended as completed, without the class link buttons", async () => {
    mockApi({
      "GET /api/bookings/bk_9f3KqT7xLm2VbN4c": jsonResponse(200, booking({ status: "COMPLETED" })),
    })
    renderApp(PATH)

    expect(
      await screen.findByRole("heading", { level: 1, name: "Leo's class has taken place" }),
    ).toBeInTheDocument()
    expect(screen.getByText("Completed")).toBeInTheDocument()
    expect(screen.getByText("This class has ended.")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Copy link" })).not.toBeInTheDocument()
    expect(screen.queryByRole("link", { name: "Open class link" })).not.toBeInTheDocument()
  })

  it("says when there is no such booking", async () => {
    mockApi({
      "GET /api/bookings/bk_unknown0000000": errorResponse(404, "BOOKING_NOT_FOUND", "Not found"),
    })
    renderApp("/bookings/bk_unknown0000000")

    expect(
      await screen.findByRole("heading", { level: 1, name: "We can't find that booking" }),
    ).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Book a free trial class" })).toHaveAttribute("href", "/")
  })

  it("offers to try again when the booking cannot be loaded", async () => {
    mockApi({
      "GET /api/bookings/bk_9f3KqT7xLm2VbN4c": [
        errorResponse(503, "BUSY", "Busy"),
        jsonResponse(200, booking()),
      ],
    })
    const { user } = renderApp(PATH)

    expect(await screen.findByText("We couldn't load your booking just now.")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Try again" }))

    expect(
      await screen.findByRole("heading", { level: 1, name: "Leo's class is booked" }),
    ).toBeInTheDocument()
  })
})
