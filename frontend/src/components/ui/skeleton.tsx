import * as React from "react"
import { cn } from "cn"

// Placeholders for something still loading. Each is invisible for its first moment and
// then fades in (see --animate-skeleton in index.css). A page that loads quickly
// therefore goes straight from its heading to its content: nothing is drawn for a
// moment only to be taken away again, which is what reads as a flicker.
const barClasses = "animate-skeleton bg-muted"

/** A block: something with a size of its own, such as a button or a timetable cell. */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div data-slot="skeleton" className={cn(barClasses, "rounded-md", className)} {...props} />
  )
}

/**
 * A bar in place of words. Put it inside the element the words will be in: it is inline
 * and sized in em, so the line keeps exactly the height the words will give it and
 * nothing moves when they arrive. Give it a width.
 */
function SkeletonText({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="skeleton"
      className={cn(
        barClasses,
        "inline-block h-[0.7em] w-24 max-w-full rounded-sm align-baseline",
        className
      )}
      {...props}
    />
  )
}

/**
 * Bars for a sentence long enough to wrap on a narrow screen: one bar for each width,
 * with a space between, so they break onto a second line about where the words will.
 */
function SkeletonSentence({ widths }: { widths: string[] }) {
  return widths.map((width, index) => (
    <React.Fragment key={index}>
      {index > 0 ? " " : null}
      <SkeletonText className={width} />
    </React.Fragment>
  ))
}

/**
 * A whole part of a page standing in for content that is loading: its sheet, its ruled
 * lines and any fixed words, as well as its bars. All of it waits and fades in together,
 * and all of it takes up its room from the start. A screen reader is given `label` and
 * nothing else: a list of empty rows would tell it nothing.
 */
function SkeletonFrame({
  label,
  className,
  children,
  ...props
}: React.ComponentProps<"div"> & { label: string }) {
  return (
    <div
      data-slot="skeleton-frame"
      aria-busy="true"
      className={cn("animate-skeleton-frame", className)}
      {...props}
    >
      <p className="sr-only">{label}</p>
      {/* No box of its own, so the children are laid out as the frame's own. */}
      <div aria-hidden className="contents">
        {children}
      </div>
    </div>
  )
}

export { Skeleton, SkeletonText, SkeletonSentence, SkeletonFrame }
