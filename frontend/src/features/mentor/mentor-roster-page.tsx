import { useQuery } from "@tanstack/react-query"
import { Link } from "react-router"

import { LoadError } from "@/components/load-error"
import { Page } from "@/components/page"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { TextLink } from "@/components/ui/text-link"
import { mentorsQuery } from "@/features/mentor/queries"

export function MentorRosterPage() {
  const mentors = useQuery(mentorsQuery)

  return (
    <Page
      title="See your classes"
      lead={
        <p>Choose your name to see the trial classes booked with you over the next two weeks.</p>
      }
    >
      {mentors.data ? (
        <Card padding="none">
          <ul aria-label="Mentors">
            {mentors.data.mentors.map((mentor) => (
              <li key={mentor.id} className="border-b border-border px-4 last:border-b-0 sm:px-6">
                <TextLink asChild size="target" className="w-full py-1 text-lg">
                  <Link to={`/mentor/${mentor.id}`}>{mentor.name}</Link>
                </TextLink>
              </li>
            ))}
          </ul>
        </Card>
      ) : mentors.isPending ? (
        <Card padding="none" aria-busy="true">
          <p className="sr-only">Loading mentors</p>
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className="border-b border-border px-4 py-4 last:border-b-0 sm:px-6">
              <Skeleton className="h-4 w-40" />
            </div>
          ))}
        </Card>
      ) : (
        <LoadError
          message="We couldn't load the list of mentors just now."
          onRetry={() => void mentors.refetch()}
          retrying={mentors.isFetching}
        />
      )}
    </Page>
  )
}
