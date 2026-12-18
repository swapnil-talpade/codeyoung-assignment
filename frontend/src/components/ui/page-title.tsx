import * as React from "react"
import { cn } from "cn"

/**
 * The page's one h1, set in Zilla Slab. It takes focus when the route changes, so a
 * screen reader starts reading the new page from its title.
 */
function PageTitle({ className, children, ...props }: React.ComponentProps<"h1">) {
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
      {children}
    </h1>
  )
}

export { PageTitle }
