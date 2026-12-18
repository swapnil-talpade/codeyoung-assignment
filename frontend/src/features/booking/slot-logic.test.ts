import { describe, expect, it } from "vitest"

import { day, londonAutumnSlots, newYorkSlots, slot } from "@/test/fixtures"
import {
  dayStatus,
  defaultDate,
  findSlot,
  groupByPeriod,
  hasMixedZones,
  inTimeOrder,
  listTimes,
  nearestOpenSlots,
  nearestOpenSlotToDay,
  timeRelativeTo,
  zoneReadingsFor,
} from "@/features/booking/slot-logic"
import { formatClock } from "@/lib/time"

const { days } = newYorkSlots()

function at(startUtc: string) {
  const found = findSlot(days, startUtc)
  if (!found) throw new Error(`No slot at ${startUtc}`)
  return found
}

const fourPm = at("2027-03-16T20:00:00Z")

describe("nearestOpenSlots", () => {
  it("gives the three open times nearest a full one, earlier first when two are equally near", () => {
    // 5:00 PM is an hour after; 2:00 PM and 6:00 PM are both two hours away.
    const nearest = nearestOpenSlots(days, fourPm.start_utc)
    expect(nearest.map((s) => formatClock(s.start_local))).toEqual(["5:00 PM", "2:00 PM", "6:00 PM"])
  })

  it("skips full times and the time itself", () => {
    const nearest = nearestOpenSlots(days, fourPm.start_utc, 10)
    expect(nearest.every((s) => s.status === "available")).toBe(true)
    expect(nearest.map((s) => s.start_utc)).not.toContain(fourPm.start_utc)
  })

  it("measures distance in real time, so a clock change between two times cannot skew it", () => {
    // 1:00 AM BST and 1:00 AM GMT read the same on the clock but are an hour apart.
    const { days: london } = londonAutumnSlots()
    const full = london[0].slots[3] // 2:00 AM GMT
    const nearest = nearestOpenSlots(london, full.start_utc, 3)
    expect(nearest.map((s) => `${formatClock(s.start_local)} ${s.tz_abbr}`)).toEqual([
      "1:00 AM GMT",
      "1:00 AM BST",
      "12:00 AM BST",
    ])
  })

  it("returns nothing when nothing is open", () => {
    const closed = [day("2027-03-15", [slot("2027-03-15T17:00:00-04:00", "EDT", "full")])]
    expect(nearestOpenSlots(closed, closed[0].slots[0].start_utc)).toEqual([])
  })
})

describe("inTimeOrder", () => {
  it("lists the nearest times in the order they happen, without changing the list it was given", () => {
    const nearest = nearestOpenSlots(days, fourPm.start_utc)
    const ordered = inTimeOrder(nearest)
    expect(ordered.map((s) => formatClock(s.start_local))).toEqual(["2:00 PM", "5:00 PM", "6:00 PM"])
    expect(nearest.map((s) => formatClock(s.start_local))).toEqual(["5:00 PM", "2:00 PM", "6:00 PM"])
  })

  it("orders by the instant, so the first 1:00 AM of a clock-change night comes before the second", () => {
    const { days: london } = londonAutumnSlots()
    const ordered = inTimeOrder(nearestOpenSlots(london, london[0].slots[3].start_utc, 3))
    expect(ordered.map((s) => `${formatClock(s.start_local)} ${s.tz_abbr}`)).toEqual([
      "12:00 AM BST",
      "1:00 AM BST",
      "1:00 AM GMT",
    ])
  })
})

describe("nearestOpenSlotToDay", () => {
  it("points a full or empty day to the first open time after it", () => {
    expect(nearestOpenSlotToDay(days, "2027-03-15")?.start_local).toBe("2027-03-16T09:00:00-04:00")
    expect(nearestOpenSlotToDay(days, "2027-03-17")?.start_local).toBe("2027-03-18T09:00:00-04:00")
  })

  it("looks back when nothing is open after the day", () => {
    const tail = [...days, day("2027-03-19", [])]
    expect(nearestOpenSlotToDay(tail, "2027-03-19")?.start_local).toBe("2027-03-18T10:00:00-04:00")
  })
})

describe("dayStatus", () => {
  it("counts open times, and says Full or No classes otherwise", () => {
    expect(days.map(dayStatus)).toEqual(["Full", "5 open", "No classes", "2 open"])
  })
})

describe("groupByPeriod", () => {
  it("groups times by the part of the parent's day they start in", () => {
    const groups = groupByPeriod(days[1].slots)
    expect(groups.map((g) => [g.period, g.slots.map((s) => formatClock(s.start_local))])).toEqual([
      ["Morning", ["9:00 AM", "10:00 AM"]],
      ["Afternoon", ["2:00 PM", "3:00 PM", "4:00 PM"]],
      ["Evening", ["5:00 PM", "6:00 PM", "7:00 PM"]],
    ])
  })

  it("puts both 1:00 AM slots of a clock-change night in the early morning", () => {
    const [group] = groupByPeriod(londonAutumnSlots().days[0].slots)
    expect(group.period).toBe("Early morning")
    expect(group.slots).toHaveLength(4)
  })
})

describe("hasMixedZones", () => {
  it("is true only on a day the clocks change", () => {
    expect(hasMixedZones(londonAutumnSlots().days[0].slots)).toBe(true)
    expect(hasMixedZones(days[1].slots)).toBe(false)
  })
})

describe("defaultDate", () => {
  it("opens on the chosen time's day, or else the first day with an open time", () => {
    expect(defaultDate(days, null)).toBe("2027-03-16")
    expect(defaultDate(days, "2027-03-18T13:00:00Z")).toBe("2027-03-18")
  })
})

describe("timeRelativeTo and listTimes", () => {
  it("names the day only when it differs from the time it is compared with", () => {
    const sixPm = at("2027-03-16T22:00:00Z")
    const thursday = at("2027-03-18T13:00:00Z")
    expect(timeRelativeTo(sixPm, fourPm)).toBe("6:00 PM")
    expect(timeRelativeTo(thursday, fourPm)).toBe("9:00 AM on Thursday 18 March")
    expect(listTimes([sixPm, thursday], fourPm)).toBe("6:00 PM and 9:00 AM on Thursday 18 March")
  })

  it("names the zone when the two times are in different ones", () => {
    const [, bst, gmt] = londonAutumnSlots().days[0].slots
    expect(timeRelativeTo(gmt, bst)).toBe("1:00 AM GMT")
    expect(timeRelativeTo(bst, gmt)).toBe("1:00 AM BST")
  })
})

describe("zoneReadingsFor", () => {
  it("gives both readings on a clock-change day", () => {
    const { days: london } = londonAutumnSlots()
    expect(zoneReadingsFor(london, "2027-10-31")).toEqual([
      { abbr: "BST", offset: "+01:00" },
      { abbr: "GMT", offset: "+00:00" },
    ])
  })

  it("borrows another day's reading for a day without classes", () => {
    expect(zoneReadingsFor(days, "2027-03-17")).toEqual([{ abbr: "EDT", offset: "-04:00" }])
  })
})
