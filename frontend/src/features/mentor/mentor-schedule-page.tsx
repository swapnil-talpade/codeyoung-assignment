import { useQuery } from "@tanstack/react-query"
import { Link, useParams } from "react-router"

import { ApiError } from "@/api/errors"
import type { MentorSchedule } from "@/api/types"
import { LoadError } from "@/components/load-error"
import { Page } from "@/components/page"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { SkeletonFrame, SkeletonSentence } from "@/components/ui/skeleton"
import { TextLink } from "@/components/ui/text-link"
import { mentorScheduleQuery } from "@/features/mentor/queries"
import { ScheduleDay, ScheduleDaySkeleton } from "@/features/mentor/schedule-day"
import { hasClasses, mentorReadings } from "@/features/mentor/schedule-logic"
import { EXPECTED_DAYS } from "@/lib/horizon"
import { describeZone } from "@/lib/time"
import { placeName } from "@/lib/zones"

export function MentorSchedulePage() {
  const { mentorId = "" } = useParams()
  // Mentor ids are small plain numbers, so anything else cannot be one and is not worth
  // asking about. Nine digits also keeps the number exact when it is put back in a URL.
  if (!/^\d{1,9}$/.test(mentorId)) return mentorNotFound()
  return <MentorScheduleView mentorId={Number(mentorId)} />
}

function MentorScheduleView({ mentorId }: { mentorId: number }) {
  const query = useQuery(mentorScheduleQuery(mentorId))
  const schedule = query.data

  // After a failed background refresh the last schedule is still worth showing.
  if (schedule) {
    const zone = describeZone(placeName(schedule.mentor.timezone), mentorReadings(schedule))
    return (
      <Page
        title={`${schedule.mentor.name}'s classes`}
        aside={<RosterLink>Choose another mentor</RosterLink>}
        lead={<p>Times are in {zone}.</p>}
      >
        <Schedule schedule={schedule} refreshFailed={query.isError} />
      </Page>
    )
  }

  if (query.isPending) {
    return (
      <Page
        title="Mentor classes"
        headingPending
        aside={<RosterLink>Choose another mentor</RosterLink>}
        lead={
          <p>
            <SkeletonSentence widths={["w-56", "w-36"]} />
          </p>
        }
      >
        <SkeletonFrame label="Loading classes" className="flex flex-col gap-6">
          <ol className="flex flex-col">
            {Array.from({ length: EXPECTED_DAYS }, (_, index) => (
              <ScheduleDaySkeleton key={index} />
            ))}
          </ol>
          <RefreshNote />
        </SkeletonFrame>
      </Page>
    )
  }

  if (query.error instanceof ApiError && query.error.status === 404) return mentorNotFound()

  return (
    <Page title="Mentor classes">
      <LoadError
        message="We couldn't load your classes just now."
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    </Page>
  )
}

function Schedule({ schedule, refreshFailed }: { schedule: MentorSchedule; refreshFailed: boolean }) {
  return (
    <>
      {refreshFailed ? (
        <Alert>
          <AlertDescription>
            <p>We couldn't check for new bookings just now. We'll try again shortly.</p>
          </AlertDescription>
        </Alert>
      ) : null}

      {hasClasses(schedule) ? (
        <ol aria-label="Your next two weeks" className="flex flex-col">
          {schedule.days.map((day) => (
            <ScheduleDay key={day.date} day={day} cap={schedule.max_classes_per_day} />
          ))}
        </ol>
      ) : (
        <Alert>
          <AlertTitle>No trial classes booked yet.</AlertTitle>
          <AlertDescription>
            <p>Classes booked with you for the next two weeks will appear here.</p>
          </AlertDescription>
        </Alert>
      )}

      <RefreshNote />
    </>
  )
}

function RefreshNote() {
  return (
    <p className="text-sm text-muted-foreground">
      This page checks for new bookings every 30 seconds.
    </p>
  )
}

/** A plain element, not a component, so it renders as the same Page as the loading state. */
function mentorNotFound() {
  return (
    <Page title="Mentor not found" heading="We can't find that mentor">
      <p>The link may be out of date, or the number in it may be mistyped.</p>
      <p>
        <RosterLink>Choose from the list of mentors</RosterLink>
      </p>
    </Page>
  )
}

function RosterLink({ children }: { children: string }) {
  return (
    <TextLink asChild size="target">
      <Link to="/mentor">{children}</Link>
    </TextLink>
  )
}
