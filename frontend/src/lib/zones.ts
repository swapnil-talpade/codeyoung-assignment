/** Time zones the parent can choose from, and how each is named on screen. */

export const FALLBACK_ZONE = "America/New_York"
export const MENTOR_ZONE = "Asia/Kolkata"

export interface ZoneOption {
  zone: string
  place: string
  /** Shown beside the place and searched, so "Eastern" finds New York. */
  region: string
}

/** Where most parents are. Arizona is listed apart from Denver because it keeps one offset all year. */
export const COMMON_ZONES: ZoneOption[] = [
  { zone: "America/New_York", place: "New York", region: "US Eastern" },
  { zone: "America/Chicago", place: "Chicago", region: "US Central" },
  { zone: "America/Denver", place: "Denver", region: "US Mountain" },
  { zone: "America/Phoenix", place: "Phoenix", region: "Arizona" },
  { zone: "America/Los_Angeles", place: "Los Angeles", region: "US Pacific" },
  { zone: "America/Anchorage", place: "Anchorage", region: "Alaska" },
  { zone: "Pacific/Honolulu", place: "Honolulu", region: "Hawaii" },
  { zone: "Europe/London", place: "London", region: "United Kingdom" },
  { zone: "Europe/Dublin", place: "Dublin", region: "Ireland" },
  { zone: MENTOR_ZONE, place: "India", region: "Kolkata, Mumbai, Delhi" },
]

/** Old names that browsers still report. Both are valid zones on the server. */
const ALIASES: Record<string, string> = {
  "Asia/Calcutta": MENTOR_ZONE,
}

export function canonicalZone(zone: string): string {
  return ALIASES[zone] ?? zone
}

/** "New York" for America/New_York, "India" for Asia/Kolkata, "Buenos Aires" for America/Argentina/Buenos_Aires. */
export function placeName(zone: string): string {
  const canonical = canonicalZone(zone)
  const common = COMMON_ZONES.find((option) => option.zone === canonical)
  if (common) return common.place
  const city = canonical.split("/").at(-1) ?? canonical
  return city.replaceAll("_", " ")
}

function regionName(zone: string): string {
  return zone.split("/").slice(0, -1).join(", ").replaceAll("_", " ")
}

/** The browser's own zone, which is where the parent most likely is. */
export function detectZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || FALLBACK_ZONE
  } catch {
    return FALLBACK_ZONE
  }
}

/** Every zone the browser knows, apart from the common ones, sorted by place. */
export function otherZones(): ZoneOption[] {
  const listed = new Set(COMMON_ZONES.map((option) => option.zone))
  return Intl.supportedValuesOf("timeZone")
    .filter((zone) => !listed.has(canonicalZone(zone)) && !zone.startsWith("Etc/"))
    .map((zone) => ({ zone, place: placeName(zone), region: regionName(zone) }))
    .sort((a, b) => a.place.localeCompare(b.place))
}
