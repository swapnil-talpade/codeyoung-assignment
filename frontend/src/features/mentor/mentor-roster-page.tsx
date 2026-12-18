import { useQuery } from "@tanstack/react-query"
import { Link } from "react-router"

import { LoadError } from "@/components/load-error"
import { Page } from "@/components/page"
import { Card } from "@/components/ui/card"
import { SkeletonFrame, SkeletonText } from "@/components/ui/skeleton"
import { TextLink } from "@/components/ui/text-link"
import { mentorsQuery } from "@/features/mentor/queries"

/** The school has ten mentors. Another number only makes the placeholder a few rows out. */
const EXPECTED_MENTORS = 10
/** Names differ in length, so the bars do too. */
const NAME_WIDTHS = ["w-36", "w-44", "w-32", "w-40"]

const ROW = "border-b border-border px-4 last:border-b-0 sm:px-6"
const ROW_LINK = "w-full py-1 text-lg"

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
              <li key={mentor.id} className={ROW}>
                <TextLink asChild size="target" className={ROW_LINK}>
                  <Link to={`/mentor/${mentor.id}`}>{mentor.name}</Link>
                </TextLink>
              </li>
            ))}
          </ul>
        </Card>
      ) : mentors.isPending ? (
        <SkeletonFrame label="Loading mentors">
          <Card padding="none">
            <ul>
              {Array.from({ length: EXPECTED_MENTORS }, (_, index) => (
                <li key={index} className={ROW}>
                  {/* The link's own box, so a row is as tall as the name it stands for. */}
                  <TextLink asChild size="target" className={ROW_LINK}>
                    <span>
                      <SkeletonText className={NAME_WIDTHS[index % NAME_WIDTHS.length]} />
                    </span>
                  </TextLink>
                </li>
              ))}
            </ul>
          </Card>
        </SkeletonFrame>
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
