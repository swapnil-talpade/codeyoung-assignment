import { queryOptions } from "@tanstack/react-query"

import { getMentors, getMentorSchedule } from "@/api/client"

/** How often the dashboard checks for new bookings while it is open. */
export const SCHEDULE_REFRESH_MS = 30_000

export const mentorsQuery = queryOptions({
  queryKey: ["mentors"],
  queryFn: ({ signal }) => getMentors(signal),
  staleTime: 5 * 60_000,
})

export function mentorScheduleQuery(mentorId: number) {
  return queryOptions({
    queryKey: ["mentor-schedule", mentorId],
    queryFn: ({ signal }) => getMentorSchedule(mentorId, signal),
    refetchInterval: SCHEDULE_REFRESH_MS,
    refetchOnWindowFocus: true,
  })
}
