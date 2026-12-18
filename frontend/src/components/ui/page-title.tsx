import * as React from "react"
import { cn } from "cn"

import { SkeletonText } from "@/components/ui/skeleton"

/**
 * The page's one h1, set in Zilla Slab. It takes focus when the route changes, so a
 * screen reader starts reading the new page from its title.
 */
function PageTitle({
  className,
  children,
  pending = false,
  ...props
}: React.ComponentProps<"h1"> & {
  /**
   * The words depend on something still loading. A bar is drawn where they will be, and
   * `children` is what a screen reader is told meanwhile.
   */
  pending?: boolean
}) {
  return (
    <h1
      data-slot="page-title"
      tabIndex={-1}
      className={cn(
        "font-heading text-2xl font-semibold text-balance sm:text-3xl",
        className
      )}
      {...props}
    >
      {pending ? (
        <>
          <span className="sr-only">{children}</span>
          <SkeletonText className="w-[9em]" />
        </>
      ) : (
        children
      )}
    </h1>
  )
}

export { PageTitle }
