import { screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { errorResponse, heldAnswer, jsonResponse, mockApi } from "@/test/fetch-mock"
import { fullyBookedSlots, londonAutumnSlots, newYorkSlots } from "@/test/fixtures"
import { renderApp } from "@/test/render-app"

function openBookingPage(slots = newYorkSlots(), zone = slots.timezone) {
  const api = mockApi({ "GET /api/slots": jsonResponse(200, slots) })
  const app = renderApp(`/?tz=${encodeURIComponent(zone)}`)
  return { ...api, ...app }
}

function panel() {
  return screen.getByRole("tabpanel")
}

describe("the slot picker", () => {
  it("asks for the fortnight in the parent's zone and opens on the first day with an open time", async () => {
    const { requests } = openBookingPage()

    const tuesday = await screen.findByRole("tab", { name: "Tue 16 March, 5 open" })
    expect(tuesday).toHaveAttribute("aria-selected", "true")
    expect(screen.getByRole("tab", { name: "Mon 15 March, Full" })).toBeInTheDocument()
    expect(screen.getByRole("tab", { name: "Wed 17 March, No classes" })).toBeInTheDocument()
    expect(screen.getByRole("tab", { name: "Thu 18 March, 2 open" })).toBeInTheDocument()

    expect(requests).toHaveLength(1)
    expect(requests[0].url.searchParams.get("tz")).toBe("America/New_York")
    expect(document.title).toBe("Book a free trial class")
  })

  it("has its title and zone in place while the times load, and says they are loading", async () => {
    const slots = heldAnswer(jsonResponse(200, newYorkSlots()))
    mockApi({ "GET /api/slots": slots.answer })
    renderApp("/?tz=America%2FNew_York")

    const title = await screen.findByRole("heading", { level: 1, name: "Book a free trial class" })
    expect(screen.getByRole("button", { name: "Time zone: New York" })).toBeInTheDocument()
    expect(screen.getByText("Loading times")).toBeInTheDocument()
    // The placeholder timetable is for the eye only.
    expect(screen.queryByRole("list")).not.toBeInTheDocument()

    slots.release()

    expect(await screen.findByRole("tab", { name: "Tue 16 March, 5 open" })).toBeInTheDocument()
    expect(screen.getByText("EDT (UTC−4)")).toBeInTheDocument()
    expect(screen.queryByText("Loading times")).not.toBeInTheDocument()
    expect(screen.getByRole("heading", { level: 1 })).toBe(title)
  })

  it("names the zone with its place, abbreviation and offset", async () => {
    openBookingPage()
    await screen.findByRole("tabpanel")

    expect(screen.getByRole("button", { name: "Time zone: New York" })).toBeInTheDocument()
    expect(screen.getByText("EDT (UTC−4)")).toBeInTheDocument()
  })

  it("shows open and full times, and keeps full ones reachable rather than disabled", async () => {
    openBookingPage()
    await screen.findByRole("tabpanel")

    const open = within(panel()).getByRole("button", { name: "5:00 PM" })
    expect(open).toHaveAttribute("aria-pressed", "false")

    const full = within(panel()).getByRole("button", { name: "4:00 PM, Full" })
    expect(full).toHaveAttribute("aria-disabled", "true")
    expect(full).toBeEnabled()
  })

  it("marks the chosen time and brings up the details for it", async () => {
    const { user } = openBookingPage()
    await screen.findByRole("tabpanel")

    await user.click(within(panel()).getByRole("button", { name: "5:00 PM" }))

    expect(within(panel()).getByRole("button", { name: "5:00 PM" })).toHaveAttribute(
      "aria-pressed",
      "true",
    )
    const yourClass = screen.getByRole("region", { name: "Your class" })
    expect(yourClass).toHaveTextContent("Tuesday 16 March, 5:00 PM to 6:00 PM EDT")
    expect(within(yourClass).getByRole("button", { name: "Book this class" })).toBeInTheDocument()
  })

  it("explains a full time and offers the three nearest open times in the order they happen", async () => {
    const { user } = openBookingPage()
    await screen.findByRole("tabpanel")

    await user.click(within(panel()).getByRole("button", { name: "4:00 PM, Full" }))

    expect(screen.getByText("4:00 PM is fully booked.")).toBeInTheDocument()
    const offers = screen.getAllByRole("button", { name: /^Choose / })
    expect(offers.map((offer) => offer.getAttribute("aria-label"))).toEqual([
      "Choose 2:00 PM on Tuesday 16 March",
      "Choose 5:00 PM on Tuesday 16 March",
      "Choose 6:00 PM on Tuesday 16 March",
    ])
    // Looking at a full time is not choosing it.
    expect(screen.queryByRole("region", { name: "Your class" })).not.toBeInTheDocument()
  })

  it("chooses an offered time in one step and moves focus to it", async () => {
    const { user } = openBookingPage()
    await screen.findByRole("tabpanel")

    await user.click(within(panel()).getByRole("button", { name: "4:00 PM, Full" }))
    await user.click(screen.getByRole("button", { name: "Choose 2:00 PM on Tuesday 16 March" }))

    const twoPm = within(panel()).getByRole("button", { name: "2:00 PM" })
    expect(twoPm).toHaveAttribute("aria-pressed", "true")
    expect(twoPm).toHaveFocus()
    expect(screen.queryByText("4:00 PM is fully booked.")).not.toBeInTheDocument()
  })

  it("says when every mentor is booked on a day, and goes to the nearest open time", async () => {
    const { user } = openBookingPage()
    await user.click(await screen.findByRole("tab", { name: "Mon 15 March, Full" }))

    expect(within(panel()).getByText("All mentors are booked on Monday 15 March.")).toBeInTheDocument()
    expect(within(panel()).getByText("The nearest open time is 9:00 AM on Tuesday 16 March.")).toBeInTheDocument()
    expect(within(panel()).getByRole("button", { name: "5:00 PM, Full" })).toHaveAttribute(
      "aria-disabled",
      "true",
    )

    await user.click(within(panel()).getByRole("button", { name: "Go to Tuesday 16 March" }))

    expect(screen.getByRole("tab", { name: "Tue 16 March, 5 open" })).toHaveAttribute(
      "aria-selected",
      "true",
    )
    expect(within(panel()).getByRole("button", { name: "9:00 AM" })).toHaveFocus()
  })

  it("says when no classes run on a day", async () => {
    const { user } = openBookingPage()
    await user.click(await screen.findByRole("tab", { name: "Wed 17 March, No classes" }))

    expect(within(panel()).getByText("No classes run on Wednesday 17 March.")).toBeInTheDocument()
    expect(within(panel()).getByRole("button", { name: "Go to Thursday 18 March" })).toBeInTheDocument()
    expect(within(panel()).queryAllByRole("button", { pressed: false })).toHaveLength(0)
  })

  it("tells the two 1:00 AM slots of a clock-change night apart by their zones", async () => {
    openBookingPage(londonAutumnSlots())
    await screen.findByRole("tabpanel")

    expect(within(panel()).getByRole("button", { name: "1:00 AM, BST" })).toBeInTheDocument()
    expect(within(panel()).getByRole("button", { name: "1:00 AM, GMT" })).toBeInTheDocument()
    expect(within(panel()).getByRole("button", { name: "2:00 AM, GMT, full" })).toHaveAttribute(
      "aria-disabled",
      "true",
    )
    expect(screen.getByText("BST (UTC+1) then GMT (UTC+0)")).toBeInTheDocument()
  })

  it("names both zones for a class that spans the clock change", async () => {
    const { user } = openBookingPage(londonAutumnSlots())
    await screen.findByRole("tabpanel")

    await user.click(within(panel()).getByRole("button", { name: "1:00 AM, BST" }))

    expect(screen.getByRole("region", { name: "Your class" })).toHaveTextContent(
      "Sunday 31 October, 1:00 AM BST to 1:00 AM GMT",
    )
  })

  it("says so when the whole fortnight is booked", async () => {
    openBookingPage(fullyBookedSlots())

    expect(await screen.findByText("We're fully booked for the next two weeks.")).toBeInTheDocument()
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument()
  })

  it("offers to try again when the times cannot be loaded", async () => {
    mockApi({
      "GET /api/slots": [errorResponse(503, "BUSY"), jsonResponse(200, newYorkSlots())],
    })
    const { user } = renderApp("/?tz=America/New_York")

    expect(await screen.findByText("We couldn't load times just now.")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Try again" }))

    expect(await screen.findByRole("tab", { name: "Tue 16 March, 5 open" })).toBeInTheDocument()
  })

  it("falls back to New York time and says so when the server cannot use the zone", async () => {
    const { requests } = mockApi({
      "GET /api/slots": (request) =>
        request.url.searchParams.get("tz") === "Mars/Olympus_Mons"
          ? errorResponse(422, "VALIDATION_ERROR", "Invalid request", {
              fields: [{ field: "tz", message: "Unknown time zone" }],
            })
          : jsonResponse(200, newYorkSlots()),
    })
    renderApp("/?tz=Mars/Olympus_Mons")

    expect(
      await screen.findByText(/We couldn't use the time zone “Mars\/Olympus_Mons”/),
    ).toHaveTextContent("so times are shown in New York time.")
    expect(screen.getByRole("button", { name: "Time zone: New York" })).toBeInTheDocument()
    expect(requests.map((r) => r.url.searchParams.get("tz"))).toEqual([
      "Mars/Olympus_Mons",
      "America/New_York",
    ])
  })

  it("reloads the times in a zone chosen from the picker and keeps it in the address", async () => {
    const { requests, user, router } = openBookingPage()
    await screen.findByRole("tabpanel")
    requests.length = 0

    await user.click(screen.getByRole("button", { name: "Time zone: New York" }))
    await user.type(screen.getByRole("combobox", { name: "Search time zones" }), "London")
    await user.click(screen.getByRole("option", { name: "London, United Kingdom" }))

    expect(router.state.location.search).toBe("?tz=Europe%2FLondon")
    await screen.findByRole("tabpanel")
    expect(requests.map((r) => r.url.searchParams.get("tz"))).toEqual(["Europe/London"])
  })
})
