import { useQuery } from "@tanstack/react-query"
import { CheckIcon } from "lucide-react"
import { Link, useLocation, useParams } from "react-router"

import { ApiError } from "@/api/errors"
import type { Booking, BookingStatus } from "@/api/types"
import { LoadError } from "@/components/load-error"
import { Page } from "@/components/page"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Highlight } from "@/components/ui/highlight"
import { Separator } from "@/components/ui/separator"
import {
  Skeleton,
  SkeletonFrame,
  SkeletonSentence,
  SkeletonText,
} from "@/components/ui/skeleton"
import { TextLink } from "@/components/ui/text-link"
import { CopyLinkButton } from "@/features/booking/copy-link-button"
import { bookingQuery } from "@/features/booking/queries"
import { wasFoundAgain } from "@/features/booking/use-book-class"
import { describeZone, formatClock, formatLongDate, formatTimeRange, readingsOf } from "@/lib/time"
import { placeName } from "@/lib/zones"

const STATUS: Record<BookingStatus, { label: string; heading: (child: string) => string }> = {
  CONFIRMED: { label: "Confirmed", heading: (child) => `${child}'s class is booked` },
  COMPLETED: { label: "Completed", heading: (child) => `${child}'s class has taken place` },
  CANCELLED: { label: "Cancelled", heading: (child) => `${child}'s class was cancelled` },
}

/** Works from a cold load or a refresh: the URL is all it needs. */
export function ConfirmationPage() {
  const { bookingId = "" } = useParams()
  const query = useQuery(bookingQuery(bookingId))
  const foundAgain = wasFoundAgain(useLocation().state)
  const booking = query.data

  // A failed background refresh keeps the booking already shown.
  if (booking) {
    const { label, heading } = STATUS[booking.status]
    const confirmed = booking.status === "CONFIRMED"
    return (
      <Page
        title={heading(booking.child.name)}
        badge={
          <Badge variant={confirmed ? "confirmed" : "neutral"}>
            {confirmed ? <CheckIcon aria-hidden /> : null}
            {label}
          </Badge>
        }
      >
        {foundAgain ? <FoundAgainNotice /> : null}
        <Confirmation booking={booking} />
      </Page>
    )
  }

  if (query.isPending) {
    return (
      <Page
        title="Your trial class"
        headingPending
        badge={<Skeleton className="h-7 w-28 rounded-sm" />}
      >
        {foundAgain ? <FoundAgainNotice /> : null}
        <ConfirmationSkeleton />
      </Page>
    )
  }

  if (query.error instanceof ApiError && query.error.status === 404) {
    return (
      <Page title="Booking not found" heading="We can't find that booking">
        <p>
          Check that the address is the one you were given when you booked. If you haven't
          booked yet, you can book a free trial class now.
        </p>
        <p>
          <TextLink asChild size="target">
            <Link to="/">Book a free trial class</Link>
          </TextLink>
        </p>
      </Page>
    )
  }

  return (
    <Page title="Your trial class">
      <LoadError
        message="We couldn't load your booking just now."
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    </Page>
  )
}

/** For a parent who asked for a class and was brought to one an earlier try had booked. */
function FoundAgainNotice() {
  return (
    <Alert>
      <AlertTitle>Your first try at booking had gone through.</AlertTitle>
      <AlertDescription>
        <p>
          This is the class it booked. We didn't book another, because an email address can
          have one upcoming trial class at a time.
        </p>
      </AlertDescription>
    </Alert>
  )
}

function Confirmation({ booking }: { booking: Booking }) {
  const { status, child, mentor, parent_time: parentTime, mentor_time: mentorTime } = booking
  const confirmed = status === "CONFIRMED"
  const mentorFirstName = mentor.name.split(" ")[0]

  return (
    <>
      <Card className="flex flex-col gap-6">
        <div className="flex flex-col gap-1">
          <p className="font-heading text-xl font-medium">{formatLongDate(parentTime.start_local)}</p>
          <p className="font-heading text-2xl font-semibold tabular-nums sm:text-3xl">
            <Highlight wipe={confirmed}>{formatTimeRange(parentTime)}</Highlight>
          </p>
          <p className="text-muted-foreground">
            {describeZone(placeName(parentTime.timezone), readingsOf(parentTime))}
          </p>
        </div>

        <Separator />

        <div className="flex flex-col gap-1">
          <p className="font-semibold">
            {child.name}'s mentor is {mentor.name}.
          </p>
          <p className="text-muted-foreground">{mentor.bio}</p>
          <p>
            For {mentorFirstName} in {placeName(mentorTime.timezone)}, this is{" "}
            {formatClock(mentorTime.start_local)} on {formatLongDate(mentorTime.start_local)}.
          </p>
        </div>

        <Separator />

        <ClassLink link={booking.class_link} status={status} />

        <Separator />

        <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[8rem_1fr]">
          <dt className="text-muted-foreground">Child</dt>
          <dd>
            {child.name}
            {child.grade ? `, grade ${child.grade}` : ""}
          </dd>
          <dt className="text-muted-foreground">Booked by</dt>
          <dd className="break-words">
            {booking.parent.name}, {booking.parent.email}
          </dd>
        </dl>
      </Card>

      {confirmed ? (
        <p className="text-muted-foreground">
          This page is your confirmation. Bookmark it or copy its address.
        </p>
      ) : null}
    </>
  )
}

/**
 * The confirmation while the booking is loading: the same sheet, with the words that
 * never change already written and bars for the rest, so the page is already the size
 * it will be. Keep its wrappers in step with `Confirmation` and `ClassLink`.
 */
function ConfirmationSkeleton() {
  return (
    <SkeletonFrame label="Loading your booking" className="flex flex-col gap-6">
      <Card className="flex flex-col gap-6">
        <div className="flex flex-col gap-1">
          <p className="font-heading text-xl font-medium">
            <SkeletonText className="w-48" />
          </p>
          <p className="font-heading text-2xl font-semibold sm:text-3xl">
            <SkeletonText className="w-[8.5em]" />
          </p>
          <p>
            <SkeletonText className="w-56" />
          </p>
        </div>

        <Separator />

        <div className="flex flex-col gap-1">
          <p>
            <SkeletonText className="w-60" />
          </p>
          <p>
            <SkeletonSentence widths={["w-44", "w-32"]} />
          </p>
          <p>
            <SkeletonSentence widths={["w-60", "w-48"]} />
          </p>
        </div>

        <Separator />

        <div className="flex flex-col gap-2">
          <p className="font-semibold">Class link</p>
          <p>
            <SkeletonSentence widths={["w-60", "w-36"]} />
          </p>
          <div className="flex flex-wrap gap-2">
            <Skeleton className="h-11 w-34" />
            <Skeleton className="h-11 w-38" />
          </div>
        </div>

        <Separator />

        <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[8rem_1fr]">
          <dt className="text-muted-foreground">Child</dt>
          <dd>
            <SkeletonText className="w-28" />
          </dd>
          <dt className="text-muted-foreground">Booked by</dt>
          <dd>
            <SkeletonText className="w-64" />
          </dd>
        </dl>
      </Card>

      <p>
        <SkeletonSentence widths={["w-64", "w-52"]} />
      </p>
    </SkeletonFrame>
  )
}

const ENDED: Partial<Record<BookingStatus, string>> = {
  COMPLETED: "This class has ended.",
  CANCELLED: "This class was cancelled.",
}

function ClassLink({ link, status }: { link: string; status: BookingStatus }) {
  const ended = ENDED[status]

  return (
    <div className="flex flex-col gap-2">
      <h2 className="font-semibold">Class link</h2>
      <p className="break-all">{link}</p>
      {ended ? (
        <p className="text-muted-foreground">{ended}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <CopyLinkButton link={link} />
          <Button asChild variant="outline">
            <a href={link} target="_blank" rel="noreferrer">
              Open class link
            </a>
          </Button>
        </div>
      )}
    </div>
  )
}
