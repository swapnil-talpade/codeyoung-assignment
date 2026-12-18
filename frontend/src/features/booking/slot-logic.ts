/** Pure rules over the fortnight of slots the server sent. */

import type { Slot, SlotDay } from "@/api/types"
import {
  distinctReadings,
  formatClock,
  formatClockWithZone,
  formatLongDate,
  formatShortDay,
  localDateOf,
  zoneMark,
  type ZoneReading,
} from "@/lib/time"

export type DayAvailability = "open" | "full" | "none"

export function dayAvailability(day: SlotDay): DayAvailability {
  if (day.slots.length === 0) return "none"
  return day.available_count > 0 ? "open" : "full"
}

/** The second line of a day tab. */
export function dayStatus(day: SlotDay): string {
  const labels: Record<DayAvailability, string> = {
    open: `${day.available_count} open`,
    full: "Full",
    none: "No classes",
  }
  return labels[dayAvailability(day)]
}

/** Parts of the parent's day, by the hour each starts on their clock. */
const PERIODS = [
  { name: "Early morning", fromHour: 0 },
  { name: "Morning", fromHour: 6 },
  { name: "Afternoon", fromHour: 12 },
  { name: "Evening", fromHour: 17 },
]

export interface SlotGroup {
  period: string
  slots: Slot[]
}

export function groupByPeriod(slots: Slot[]): SlotGroup[] {
  const groups = PERIODS.map((period) => ({ period: period.name, slots: [] as Slot[] }))
  for (const slot of slots) {
    const hour = Number(slot.start_local.slice(11, 13))
    const index = PERIODS.findLastIndex((period) => hour >= period.fromHour)
    groups[index].slots.push(slot)
  }
  return groups.filter((group) => group.slots.length > 0)
}

/**
 * True on a clock-change day, when the slots do not all share one zone reading. Each
 * slot then carries its abbreviation, so the two 1:00 AM slots can be told apart.
 */
export function hasMixedZones(slots: Slot[]): boolean {
  return new Set(slots.map((slot) => `${slot.tz_abbr} ${slot.utc_offset}`)).size > 1
}

/** "5:00 PM", or "1:00 AM BST" when its day needs the zone to tell slots apart. */
export function slotTime(slot: Slot, withZone: boolean): string {
  return withZone ? formatClockWithZone(slot.start_local, slot.tz_abbr) : formatClock(slot.start_local)
}

function allSlots(days: SlotDay[]): Slot[] {
  return days.flatMap((day) => day.slots)
}

export function findSlot(days: SlotDay[], startUtc: string): Slot | undefined {
  return allSlots(days).find((slot) => slot.start_utc === startUtc)
}

export function hasOpenSlots(days: SlotDay[]): boolean {
  return days.some((day) => day.available_count > 0)
}

/** The slot's date on the parent's calendar, which is the day tab it sits under. */
export function slotDate(slot: Slot): string {
  return localDateOf(slot.start_local)
}

/** "Wed 17", to say which day a time is on when it is not the day in view. */
export function shortDate(slot: Slot): string {
  const { weekday, day } = formatShortDay(slot.start_local)
  return `${weekday} ${day}`
}

/**
 * The open slots nearest in time to `targetUtc`, nearest first. When two are equally
 * near, the earlier one comes first. Times are compared as instants, so a clock change
 * between them cannot skew the distance.
 */
export function nearestOpenSlots(days: SlotDay[], targetUtc: string, count = 3): Slot[] {
  const target = Date.parse(targetUtc)
  return allSlots(days)
    .filter((slot) => slot.status === "available" && slot.start_utc !== targetUtc)
    .map((slot) => ({ slot, at: Date.parse(slot.start_utc) }))
    .sort((a, b) => Math.abs(a.at - target) - Math.abs(b.at - target) || a.at - b.at)
    .slice(0, count)
    .map(({ slot }) => slot)
}

/**
 * The same slots in the order they happen. The nearest times are found nearest first,
 * but a list of them is read like a timetable, earliest first.
 */
export function inTimeOrder(slots: Slot[]): Slot[] {
  return slots.toSorted((a, b) => Date.parse(a.start_utc) - Date.parse(b.start_utc))
}

/** For a day with nothing open: the first open slot after it, or else the last one before it. */
export function nearestOpenSlotToDay(days: SlotDay[], date: string): Slot | undefined {
  const open = allSlots(days).filter((slot) => slot.status === "available")
  return open.find((slot) => slotDate(slot) > date) ?? open.findLast((slot) => slotDate(slot) < date)
}

/** The day to show first: the chosen slot's, else the first with an open time, else the first. */
export function defaultDate(days: SlotDay[], chosenUtc: string | null): string | undefined {
  const chosen = chosenUtc ? findSlot(days, chosenUtc) : undefined
  if (chosen) return slotDate(chosen)
  return (days.find((day) => day.available_count > 0) ?? days.at(0))?.date
}

/**
 * The zone readings to name above the timetable: those of the day in view, or, for a
 * day without classes, those of the first day that has some.
 */
export function zoneReadingsFor(days: SlotDay[], date: string): ZoneReading[] {
  const day = days.find((d) => d.date === date)
  const slots = day?.slots.length ? day.slots : (days.find((d) => d.slots.length)?.slots ?? [])
  return distinctReadings(slots.map((slot) => ({ abbr: slot.tz_abbr, offset: slot.utc_offset })))
}

/**
 * A time named against another one: "6:00 PM" on the same day, "9:00 AM on Wednesday
 * 17 March" on another, with the zone when the two are in different zones.
 */
export function timeRelativeTo(slot: Slot, other: Slot): string {
  const sameZone = zoneMark(readingOf(slot)) === zoneMark(readingOf(other))
  const time = slotTime(slot, !sameZone)
  return slotDate(slot) === slotDate(other) ? time : `${time} on ${formatLongDate(slot.start_local)}`
}

function readingOf(slot: Slot): ZoneReading {
  return { abbr: slot.tz_abbr, offset: slot.utc_offset }
}

/** "5:00 PM, 2:00 PM and 9:00 AM on Thursday 18 March", each named against `reference`. */
export function listTimes(slots: Slot[], reference: Slot): string {
  const times = slots.map((slot) => timeRelativeTo(slot, reference))
  if (times.length < 2) return times.join("")
  return `${times.slice(0, -1).join(", ")} and ${times.at(-1)}`
}

/** The DOM id of a slot's cell, so focus can be moved to it. */
export function slotCellId(startUtc: string): string {
  return `slot-${startUtc}`
}
