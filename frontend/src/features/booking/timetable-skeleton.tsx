import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { TimeSlotGrid } from "@/components/ui/time-slot"

const DAY_COUNT = 7
const ROW_LENGTHS = [3, 5, 4]

/** Placeholder rows in the shape of the timetable, so nothing jumps when it arrives. */
export function TimetableSkeleton() {
  return (
    <Card padding="none" className="overflow-hidden" aria-busy="true">
      <p className="sr-only">Loading times</p>
      <div className="flex overflow-hidden border-b border-border sm:grid sm:grid-cols-7">
        {Array.from({ length: DAY_COUNT }, (_, index) => (
          <div key={index} className="flex w-22 shrink-0 flex-col gap-2 px-3 py-3 sm:w-auto">
            <Skeleton className="h-4 w-12" />
            <Skeleton className="h-3 w-10" />
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-4 p-4 sm:p-6">
        <Skeleton className="h-6 w-48" />
        {ROW_LENGTHS.map((length, row) => (
          <div
            key={row}
            className="grid gap-2 border-t border-border pt-4 sm:grid-cols-[8rem_1fr] sm:gap-x-4"
          >
            <Skeleton className="h-4 w-20 sm:mt-3.5" />
            <TimeSlotGrid aria-hidden>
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
  )
}
