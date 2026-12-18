import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

// One cell of the timetable. The chosen cell is marked with the highlighter and also
// gets an ink edge, because yellow on white alone is too faint to read as a state.
const timeSlotVariants = cva(
  "inline-flex min-h-12 w-full flex-col items-center justify-center rounded-md border px-2 py-1 text-base leading-tight tabular-nums transition-colors",
  {
    variants: {
      status: {
        available: "border-input bg-card font-semibold text-foreground hover:bg-muted",
        full: "border-dashed border-input bg-transparent text-muted-foreground hover:bg-muted",
      },
      chosen: {
        true: "highlight border-foreground ring-1 ring-foreground ring-inset motion-safe:animate-highlight",
        false: "",
      },
    },
    defaultVariants: {
      status: "available",
      chosen: false,
    },
  }
)

/**
 * A full time stays focusable and clickable (aria-disabled, not disabled) so it can
 * explain itself when chosen; the caller decides what choosing it does.
 */
function TimeSlot({
  time,
  note,
  status = "available",
  chosen = false,
  className,
  ...props
}: Omit<React.ComponentProps<"button">, "children"> &
  VariantProps<typeof timeSlotVariants> & {
    time: string
    /** A second line: the zone on a clock-change day, "Full", or another date. */
    note?: string
  }) {
  const isFull = status === "full"
  const isChosen = !isFull && Boolean(chosen)

  return (
    <button
      type="button"
      data-slot="time-slot"
      data-status={status}
      aria-pressed={isFull ? undefined : isChosen}
      aria-disabled={isFull || undefined}
      className={cn(timeSlotVariants({ status, chosen: isChosen }), className)}
      {...props}
    >
      <span>{time}</span>
      {note ? (
        <>
          {/* Makes the accessible name "4:00 PM, Full", not "4:00 PMFull". The space is
              a text node between flex items, so it takes no room on screen. */}
          <span className="sr-only">,</span>{" "}
          <span
            className={cn(
              "text-sm font-normal",
              isChosen ? "text-foreground" : "text-muted-foreground"
            )}
          >
            {note}
          </span>
        </>
      ) : null}
    </button>
  )
}

/** The list the cells sit in: as many columns as fit, each wide enough for "12:00 PM". */
function TimeSlotGrid({ className, ...props }: React.ComponentProps<"ul">) {
  return (
    <ul
      data-slot="time-slot-grid"
      className={cn(
        "grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2",
        className
      )}
      {...props}
    />
  )
}

export { TimeSlot, TimeSlotGrid }
