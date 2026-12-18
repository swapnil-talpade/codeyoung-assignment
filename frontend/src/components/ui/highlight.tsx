import * as React from "react"
import { cn } from "cn"

// The one bold element: a highlighter stroke over the chosen time. It is used for that
// and nothing else. The stroke sits low on the line, the way a highlighter is drawn.

function Highlight({
  className,
  wipe = false,
  ...props
}: React.ComponentProps<"mark"> & {
  /** Draws the stroke across from the left, once, when the mark appears. */
  wipe?: boolean
}) {
  return (
    <mark
      data-slot="highlight"
      className={cn(
        "highlight rounded-[2px] bg-transparent px-1 [--highlight-height:72%]",
        wipe && "motion-safe:animate-highlight",
        className
      )}
      {...props}
    />
  )
}

export { Highlight }
