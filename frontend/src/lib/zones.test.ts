import { afterEach, describe, expect, it, vi } from "vitest"

import { canonicalZone, detectZone, FALLBACK_ZONE, otherZones, placeName } from "@/lib/zones"

afterEach(() => {
  vi.restoreAllMocks()
})

describe("placeName", () => {
  it("uses the short names of the common zones", () => {
    expect(placeName("America/New_York")).toBe("New York")
    expect(placeName("Asia/Kolkata")).toBe("India")
  })

  it("treats the old name for India the same way", () => {
    expect(placeName("Asia/Calcutta")).toBe("India")
    expect(canonicalZone("Asia/Calcutta")).toBe("Asia/Kolkata")
  })

  it("falls back to the city in the zone's name", () => {
    expect(placeName("America/Argentina/Buenos_Aires")).toBe("Buenos Aires")
    expect(placeName("Australia/Sydney")).toBe("Sydney")
  })
})

describe("detectZone", () => {
  it("uses the browser's zone", () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
      ...new Intl.DateTimeFormat().resolvedOptions(),
      timeZone: "Europe/London",
    })
    expect(detectZone()).toBe("Europe/London")
  })

  it("falls back to New York when the browser gives none", () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
      ...new Intl.DateTimeFormat().resolvedOptions(),
      timeZone: "",
    })
    expect(detectZone()).toBe(FALLBACK_ZONE)
  })
})

describe("otherZones", () => {
  it("lists every other zone once, without the common ones", () => {
    const zones = otherZones().map((option) => option.zone)
    expect(zones).toContain("Australia/Sydney")
    expect(zones).not.toContain("America/New_York")
    expect(zones).not.toContain("Asia/Calcutta")
    expect(new Set(zones).size).toBe(zones.length)
  })
})
