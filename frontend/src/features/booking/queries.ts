import { queryOptions } from "@tanstack/react-query"

import { getBooking, getSlots } from "@/api/client"
import { isZoneRejection } from "@/api/errors"
import { FALLBACK_ZONE } from "@/lib/zones"

/**
 * If the server cannot load the zone asked for, the slots come back in the fallback
 * zone instead. The response names the zone it is in, so the page can tell the parent.
 */
async function getSlotsOrFallback(timezone: string, signal: AbortSignal) {
  try {
    return await getSlots(timezone, signal)
  } catch (error) {
    if (timezone !== FALLBACK_ZONE && isZoneRejection(error)) return getSlots(FALLBACK_ZONE, signal)
    throw error
  }
}

export const slotsKey = ["slots"] as const

export function slotsQuery(timezone: string) {
  return queryOptions({
    queryKey: [...slotsKey, timezone],
    queryFn: ({ signal }) => getSlotsOrFallback(timezone, signal),
  })
}

export function bookingQuery(id: string) {
  return queryOptions({
    queryKey: ["booking", id],
    queryFn: ({ signal }) => getBooking(id, signal),
    staleTime: 60_000,
  })
}
