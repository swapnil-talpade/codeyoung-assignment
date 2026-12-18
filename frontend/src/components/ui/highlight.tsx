import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

// The one bold element: a highlighter stroke over the chosen time. It is used for that
// and nothing else.
const highlightVariants = cva("highlight rounded-[2px] bg-transparent px-1", {
  variants: {
    stroke: {
      // A pen stroke that sits low on the line, the way a highlighter is drawn.
      marker: "[--highlight-height:72%]",
      full: "",
    },
    wipe: {
      true: "motion-safe:animate-highlight",
      false: "",
    },
  },
  defaultVariants: {
    stroke: "marker",
    wipe: false,
  },
})

function Highlight({
  className,
  stroke,
  wipe,
  ...props
}: React.ComponentProps<"mark"> & VariantProps<typeof highlightVariants>) {
  return (
    <mark
      data-slot="highlight"
      className={cn(highlightVariants({ stroke, wipe }), className)}
      {...props}
    />
  )
}

export { Highlight }
