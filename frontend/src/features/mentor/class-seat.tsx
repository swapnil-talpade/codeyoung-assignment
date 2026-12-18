import type { MentorClass } from "@/api/types"
import { Badge } from "@/components/ui/badge"
import { Seat } from "@/components/ui/seat"
import { TextLink } from "@/components/ui/text-link"
import { formatClockWithZone, formatLongDate, formatTimeRange } from "@/lib/time"
import { placeName } from "@/lib/zones"

/** One booked seat: the class in the mentor's time, and in the family's beneath it. */
export function ClassSeat({ mentorClass }: { mentorClass: MentorClass }) {
  const { mentor_time: mentorTime, parent_time: parentTime, child, parent } = mentorClass
  const completed = mentorClass.status === "COMPLETED"

  return (
    <Seat state={completed ? "completed" : "booked"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-lg font-semibold tabular-nums">{formatTimeRange(mentorTime)}</p>
        {completed ? <Badge>Completed</Badge> : null}
      </div>
      <p className="font-semibold">
        {child.name}
        {child.grade ? `, grade ${child.grade}` : ""}
      </p>
      <p>Parent: {parent.name}</p>
      <p className="text-muted-foreground">
        Their time: {formatLongDate(parentTime.start_local)},{" "}
        {formatClockWithZone(parentTime.start_local, parentTime.tz_abbr)} (
        {placeName(parentTime.timezone)})
      </p>
      {completed ? null : (
        <TextLink
          href={mentorClass.class_link}
          target="_blank"
          rel="noreferrer"
          size="target"
          className="self-start"
          aria-label={`Join class with ${child.name}`}
        >
          Join class
        </TextLink>
      )}
    </Seat>
  )
}
