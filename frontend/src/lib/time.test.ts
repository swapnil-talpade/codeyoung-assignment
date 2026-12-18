import { describe, expect, it } from "vitest"

import {
  describeZone,
  formatClock,
  formatClockWithZone,
  formatLongDate,
  formatReadings,
  formatShortDay,
  formatTimeRange,
  formatUtcOffset,
  readingsOf,
  type LocalTimes,
} from "@/lib/time"

// Every value below is a checked example from section 13 of the design doc (2027).

function times(
  start_local: string,
  end_local: string,
  tz_abbr: string,
  end_tz_abbr = tz_abbr,
): LocalTimes {
  return { start_local, end_local, tz_abbr, end_tz_abbr, utc_offset: start_local.slice(-6) }
}

describe("formatClock", () => {
  it.each([
    ["2027-03-16T17:00:00-04:00", "5:00 PM"],
    ["2027-03-17T02:30:00+05:30", "2:30 AM"],
    ["2027-03-28T00:00:00+00:00", "12:00 AM"],
    ["2027-03-16T12:00:00-04:00", "12:00 PM"],
    ["2027-03-16T23:30:00+05:30", "11:30 PM"],
  ])("reads %s as %s from the digits", (local, expected) => {
    expect(formatClock(local)).toBe(expected)
  })
})

describe("formatLongDate", () => {
  it("writes the weekday and the month as words", () => {
    expect(formatLongDate("2027-03-16T17:00:00-04:00")).toBe("Tuesday 16 March")
    expect(formatLongDate("2027-03-17T02:30:00+05:30")).toBe("Wednesday 17 March")
  })

  it("takes the date from the local time, not from the instant", () => {
    // 8:00 PM EDT on Tuesday 16 March is 5:30 AM on Wednesday 17 March in India.
    expect(formatLongDate("2027-03-16T20:00:00-04:00")).toBe("Tuesday 16 March")
    expect(formatLongDate("2027-03-17T05:30:00+05:30")).toBe("Wednesday 17 March")
  })

  it("accepts a plain date", () => {
    expect(formatLongDate("2027-11-07")).toBe("Sunday 7 November")
  })

  it("gives short day labels for the tabs", () => {
    expect(formatShortDay("2027-03-15")).toEqual({ weekday: "Mon", day: "15", month: "March" })
  })
})

describe("formatUtcOffset", () => {
  it.each([
    ["-04:00", "UTC−4"],
    ["-05:00", "UTC−5"],
    ["+05:30", "UTC+5:30"],
    ["+01:00", "UTC+1"],
    ["+00:00", "UTC+0"],
    ["+05:45", "UTC+5:45"],
    ["-03:30", "UTC−3:30"],
  ])("writes %s as %s", (offset, expected) => {
    expect(formatUtcOffset(offset)).toBe(expected)
  })
})

describe("formatTimeRange", () => {
  it("writes an ordinary class once, with its zone when asked", () => {
    const newYork = times("2027-03-16T17:00:00-04:00", "2027-03-16T18:00:00-04:00", "EDT")
    expect(formatTimeRange(newYork)).toBe("5:00 PM to 6:00 PM")
    expect(formatTimeRange(newYork, { withZone: true })).toBe("5:00 PM to 6:00 PM EDT")
  })

  it("shows both zones when a class spans the spring change in London", () => {
    const spring = times("2027-03-28T00:00:00+00:00", "2027-03-28T02:00:00+01:00", "GMT", "BST")
    expect(formatTimeRange(spring)).toBe("12:00 AM GMT to 2:00 AM BST")
    expect(formatTimeRange(spring, { withZone: true })).toBe("12:00 AM GMT to 2:00 AM BST")
  })

  it("shows both zones when a class spans the autumn change in London", () => {
    const autumn = times("2027-10-31T01:00:00+01:00", "2027-10-31T01:00:00+00:00", "BST", "GMT")
    expect(formatTimeRange(autumn)).toBe("1:00 AM BST to 1:00 AM GMT")
  })

  it("writes the offset for a zone that has no abbreviation", () => {
    const saoPaulo = times("2027-03-16T18:00:00-03:00", "2027-03-16T19:00:00-03:00", "-03")
    expect(formatTimeRange(saoPaulo, { withZone: true })).toBe("6:00 PM to 7:00 PM UTC−3")
  })
})

describe("formatClockWithZone", () => {
  it("tells apart the two 1:00 AM slots when New York's clocks go back", () => {
    expect(formatClockWithZone("2027-11-07T01:00:00-04:00", "EDT")).toBe("1:00 AM EDT")
    expect(formatClockWithZone("2027-11-07T01:00:00-05:00", "EST")).toBe("1:00 AM EST")
  })

  it("tells apart the two 1:00 AM slots when London's clocks go back", () => {
    expect(formatClockWithZone("2027-10-31T01:00:00+01:00", "BST")).toBe("1:00 AM BST")
    expect(formatClockWithZone("2027-10-31T01:00:00+00:00", "GMT")).toBe("1:00 AM GMT")
  })

  it("follows a mentor's fixed hour across the parent's clock change", () => {
    // 7:30 PM India time is 9:00 AM EST on 13 March and 10:00 AM EDT on 15 March.
    expect(formatClockWithZone("2027-03-13T09:00:00-05:00", "EST")).toBe("9:00 AM EST")
    expect(formatClockWithZone("2027-03-15T10:00:00-04:00", "EDT")).toBe("10:00 AM EDT")
    // In Phoenix it is 7:00 AM all year.
    expect(formatClockWithZone("2027-03-15T07:00:00-07:00", "MST")).toBe("7:00 AM MST")
  })
})

describe("describeZone", () => {
  it("names place, abbreviation and offset together", () => {
    expect(describeZone("New York", [{ abbr: "EDT", offset: "-04:00" }])).toBe(
      "New York time, EDT (UTC−4)",
    )
    expect(describeZone("India", [{ abbr: "IST", offset: "+05:30" }])).toBe(
      "India time, IST (UTC+5:30)",
    )
  })

  it("keeps India and Ireland apart although both say IST", () => {
    expect(describeZone("Dublin", [{ abbr: "IST", offset: "+01:00" }])).toBe(
      "Dublin time, IST (UTC+1)",
    )
  })

  it("names both readings on a day the clocks change", () => {
    const londonAutumn = [
      { abbr: "BST", offset: "+01:00" },
      { abbr: "BST", offset: "+01:00" },
      { abbr: "GMT", offset: "+00:00" },
    ]
    expect(describeZone("London", londonAutumn)).toBe("London time, BST (UTC+1) then GMT (UTC+0)")
  })

  it("names only the place when there is nothing to read the zone from", () => {
    expect(describeZone("India", [])).toBe("India time")
  })
})

describe("readingsOf", () => {
  it("adds the end's reading only across a clock change", () => {
    const plain = times("2027-03-16T17:00:00-04:00", "2027-03-16T18:00:00-04:00", "EDT")
    const spanning = times("2027-03-28T00:00:00+00:00", "2027-03-28T02:00:00+01:00", "GMT", "BST")
    expect(formatReadings(readingsOf(plain))).toBe("EDT (UTC−4)")
    expect(formatReadings(readingsOf(spanning))).toBe("GMT (UTC+0) then BST (UTC+1)")
  })
})
