import { Card } from "@/components/ui/card"
import { DayTabListSkeleton } from "@/components/ui/day-tabs"
import { Skeleton, SkeletonFrame, SkeletonText } from "@/components/ui/skeleton"
import { TimeSlotGrid } from "@/components/ui/time-slot"
import { EXPECTED_DAYS } from "@/lib/horizon"

/**
 * How many times each part of the day is drawn with. A likely shape and no more: the
 * real one depends on the zone and on how much of today is left.
 */
const ROW_LENGTHS = [3, 5, 7]

/**
 * The timetable while its times are loading: the same frame as `Timetable` and
 * `DayPanel`, with bars where the words and times will be, so the page is already the
 * size it will be. Keep its wrappers in step with theirs.
 */
export function TimetableSkeleton() {
  return (
    <SkeletonFrame label="Loading times">
      <Card padding="none" className="overflow-hidden">
        <DayTabListSkeleton count={EXPECTED_DAYS} />
        <div className="flex flex-col gap-4 p-4 sm:p-6">
          <p className="text-lg">
            <SkeletonText className="w-48" />
          </p>
          {ROW_LENGTHS.map((length, row) => (
            <div
              key={row}
              className="grid gap-2 border-t border-border pt-4 sm:grid-cols-[8rem_1fr] sm:gap-x-4"
            >
              <p className="text-sm sm:pt-3.5">
                <SkeletonText className="w-20" />
              </p>
              <TimeSlotGrid>
                {Array.from({ length }, (_, index) => (
                  <li key={index}>
                    <Skeleton className="h-12" />
                  </li>
                ))}
              </TimeSlotGrid>
            </div>
          ))}
        </div>
      </Card>
    </SkeletonFrame>
  )
}
