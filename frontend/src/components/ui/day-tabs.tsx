import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Tabs as TabsPrimitive } from "radix-ui"

import { SkeletonText } from "@/components/ui/skeleton"

// The timetable's header row: one ruled column per day. On a phone the row scrolls
// sideways and the cut-off column shows there is more; from the sm breakpoint the days
// wrap in weeks of seven, so each weekday keeps its column.

function DayTabs({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return (
    <TabsPrimitive.Root
      data-slot="day-tabs"
      className={cn("flex flex-col", className)}
      {...props}
    />
  )
}

const dayTabListClasses =
  "relative flex overflow-x-auto overscroll-x-contain border-b border-border sm:grid sm:grid-cols-7 sm:overflow-visible"

function DayTabList({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      data-slot="day-tab-list"
      className={cn(dayTabListClasses, className)}
      {...props}
    />
  )
}

const dayTabVariants = cva(
  "flex min-h-16 w-22 shrink-0 flex-col items-start justify-center gap-0.5 border-r border-b-3 border-r-border border-b-transparent px-3 py-2 text-left leading-tight tabular-nums transition-colors hover:bg-muted focus-visible:-outline-offset-3 data-[state=active]:border-b-foreground data-[state=active]:text-foreground sm:w-auto sm:[&:nth-child(7n)]:border-r-0",
  {
    variants: {
      availability: {
        open: "text-foreground",
        full: "text-muted-foreground",
        none: "text-muted-foreground",
      },
    },
    defaultVariants: {
      availability: "open",
    },
  }
)

function DayTab({
  weekday,
  day,
  month,
  status,
  availability = "open",
  className,
  ...props
}: Omit<React.ComponentProps<typeof TabsPrimitive.Trigger>, "children"> &
  VariantProps<typeof dayTabVariants> & {
    weekday: string
    day: string
    /** Read out after the day but not shown, since the panel's heading shows it. */
    month: string
    /** "9 open", "Full" or "No classes" */
    status: string
  }) {
  return (
    <TabsPrimitive.Trigger
      data-slot="day-tab"
      data-availability={availability}
      className={cn(dayTabVariants({ availability }), className)}
      {...props}
    >
      {/* The accessible name is "Tue 16 March, 9 open": the words on screen, in the same
          order, so someone using voice control can say what they see. */}
      <span className="font-semibold">
        {weekday} {day} <span className="sr-only">{month},</span>
      </span>{" "}
      <span className="text-sm">{status}</span>
    </TabsPrimitive.Trigger>
  )
}

function DayTabPanel({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="day-tab-panel"
      className={cn("focus-visible:-outline-offset-2", className)}
      {...props}
    />
  )
}

/**
 * The header row while its days are loading: the same ruled columns, built from the
 * same classes as the real row so the two cannot drift apart, with bars for the words.
 */
function DayTabListSkeleton({
  count,
  className,
  ...props
}: React.ComponentProps<"div"> & { count: number }) {
  return (
    <div
      data-slot="day-tab-list-skeleton"
      aria-hidden
      className={cn(dayTabListClasses, "pointer-events-none overflow-x-hidden", className)}
      {...props}
    >
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className={dayTabVariants()}>
          <span className="font-semibold">
            <SkeletonText className="w-12" />
          </span>
          <span className="text-sm">
            <SkeletonText className="w-10" />
          </span>
        </div>
      ))}
    </div>
  )
}

export { DayTabs, DayTabList, DayTab, DayTabPanel, DayTabListSkeleton }
