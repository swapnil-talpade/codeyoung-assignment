/**
 * Formats the times the server has already converted for display.
 *
 * Each local time arrives as ISO 8601 with its offset, "2027-03-16T17:00:00-04:00",
 * in the zone it is to be shown in. These functions read the wall-clock digits from
 * that string. They never turn it into a Date and read it back, because a Date reads
 * out in the browser's own zone, and the parent may have chosen a different one.
 */

/** The local rendering of a class or slot, as every API response carries it. */
export interface LocalTimes {
  start_local: string
  end_local: string
  tz_abbr: string
  end_tz_abbr: string
  utc_offset: string
}

/** A zone as a clock shows it at one moment: its abbreviation and UTC offset. */
export interface ZoneReading {
  abbr: string
  offset: string
}

interface WallClock {
  year: number
  month: number
  day: number
  hour: number
  minute: number
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
]
const MINUS = "−"

const LOCAL_PATTERN = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/
const TRAILING_OFFSET = /(?:Z|[+-]\d{2}:\d{2})$/
const OFFSET_PATTERN = /^([+-])(\d{2}):(\d{2})$/

/** Reads a date ("2027-03-16") or a local time ("2027-03-16T17:00:00-04:00"). */
function readWallClock(value: string): WallClock {
  const match = LOCAL_PATTERN.exec(value)
  if (!match) throw new Error(`Expected an ISO 8601 date or time, got "${value}"`)
  const [, year, month, day, hour = "0", minute = "0"] = match
  return {
    year: Number(year),
    month: Number(month),
    day: Number(day),
    hour: Number(hour),
    minute: Number(minute),
  }
}

function weekdayOf({ year, month, day }: WallClock): number {
  // Date.UTC reads the fields as a plain calendar date, so the weekday cannot shift
  // with the browser's zone the way a local Date's would.
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay()
}

/** "5:00 PM" */
export function formatClock(local: string): string {
  const { hour, minute } = readWallClock(local)
  const period = hour < 12 ? "AM" : "PM"
  const hour12 = hour % 12 === 0 ? 12 : hour % 12
  return `${hour12}:${String(minute).padStart(2, "0")} ${period}`
}

/** "Tuesday 16 March". Months are words, since 03/04 is March to an American and April to a Briton. */
export function formatLongDate(dateOrLocal: string): string {
  const date = readWallClock(dateOrLocal)
  return `${WEEKDAYS[weekdayOf(date)]} ${date.day} ${MONTHS[date.month - 1]}`
}

/** "Tue", "16" and "March", for the day tabs. */
export function formatShortDay(dateOrLocal: string): { weekday: string; day: string; month: string } {
  const date = readWallClock(dateOrLocal)
  return {
    weekday: WEEKDAYS[weekdayOf(date)].slice(0, 3),
    day: String(date.day),
    month: MONTHS[date.month - 1],
  }
}

/** The calendar date of a local time: "2027-03-16". */
export function localDateOf(local: string): string {
  return local.slice(0, 10)
}

/** The offset written at the end of a local time: "-04:00". */
function offsetOf(local: string): string {
  const match = TRAILING_OFFSET.exec(local)
  if (!match) throw new Error(`Expected a time with an offset, got "${local}"`)
  return match[0] === "Z" ? "+00:00" : match[0]
}

/** "UTC−4", "UTC+5:30", "UTC+0". */
export function formatUtcOffset(offset: string): string {
  const match = OFFSET_PATTERN.exec(offset)
  if (!match) throw new Error(`Expected an offset like -04:00, got "${offset}"`)
  const [, sign, hours, minutes] = match
  if (hours === "00" && minutes === "00") return "UTC+0"
  const minutesPart = minutes === "00" ? "" : `:${minutes}`
  return `UTC${sign === "-" ? MINUS : "+"}${Number(hours)}${minutesPart}`
}

/**
 * The tz database gives some zones no abbreviation and writes their offset in its place,
 * as "-03". Those are shown as a UTC offset instead.
 */
function hasNamedAbbreviation(abbr: string): boolean {
  return /^[A-Za-z]/.test(abbr)
}

/** "EDT", or "UTC−3" for a zone whose abbreviation is only a number. */
export function zoneMark({ abbr, offset }: ZoneReading): string {
  return hasNamedAbbreviation(abbr) ? abbr : formatUtcOffset(offset)
}

/** "5:00 PM EDT" */
export function formatClockWithZone(local: string, abbr: string): string {
  return `${formatClock(local)} ${zoneMark({ abbr, offset: offsetOf(local) })}`
}

/**
 * "5:00 PM to 6:00 PM", with the zone after it when asked for. A class that spans a
 * clock change always shows both ends' zones: "12:00 AM GMT to 2:00 AM BST".
 */
export function formatTimeRange(times: LocalTimes, { withZone = false } = {}): string {
  const [start, end] = readingsOf(times)
  const from = formatClock(times.start_local)
  const to = formatClock(times.end_local)
  if (end) return `${from} ${zoneMark(start)} to ${to} ${zoneMark(end)}`
  return withZone ? `${from} to ${to} ${zoneMark(start)}` : `${from} to ${to}`
}

/** The zone as a clock shows it when the class starts. */
export function startReading(times: LocalTimes): ZoneReading {
  return { abbr: times.tz_abbr, offset: times.utc_offset }
}

/** The zone at the start, and at the end too when a clock change falls between them. */
export function readingsOf(times: LocalTimes): ZoneReading[] {
  const start = startReading(times)
  const end = { abbr: times.end_tz_abbr, offset: offsetOf(times.end_local) }
  return zoneMark(start) === zoneMark(end) ? [start] : [start, end]
}

/** Each distinct reading once, in order: two on a clock-change day, otherwise one. */
export function distinctReadings(readings: ZoneReading[]): ZoneReading[] {
  const seen = new Set<string>()
  return readings.filter((reading) => {
    const key = `${reading.abbr} ${reading.offset}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** "EDT (UTC−4)", or "BST (UTC+1) then GMT (UTC+0)" on a day the clocks change. */
export function formatReadings(readings: ZoneReading[]): string {
  return distinctReadings(readings)
    .map((reading) =>
      hasNamedAbbreviation(reading.abbr)
        ? `${reading.abbr} (${formatUtcOffset(reading.offset)})`
        : formatUtcOffset(reading.offset),
    )
    .join(" then ")
}

/**
 * "New York time, EDT (UTC−4)". Place, abbreviation and offset always travel together,
 * because an abbreviation alone can name two zones: IST is India and also Ireland.
 */
export function describeZone(place: string, readings: ZoneReading[]): string {
  const marks = formatReadings(readings)
  return marks ? `${place} time, ${marks}` : `${place} time`
}
