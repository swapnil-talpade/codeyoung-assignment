import type { ReactNode } from "react"

import { PageTitle } from "@/components/ui/page-title"

interface PageProps {
  /** The browser tab's title. */
  title: string
  /** The h1, when it should read differently from the tab. */
  heading?: string
  /** The h1's words are still loading: a bar is drawn in their place. */
  headingPending?: boolean
  /** Above the h1, such as a status badge. */
  badge?: ReactNode
  /** Beside the h1, such as a link back to a list. */
  aside?: ReactNode
  lead?: ReactNode
  children?: ReactNode
}

/**
 * Every state of a page (loading, failed, loaded) renders through this, so the h1 stays
 * the same element as the state changes and keeps the focus a navigation put on it.
 */
export function Page({
  title,
  heading = title,
  headingPending = false,
  badge,
  aside,
  lead,
  children,
}: PageProps) {
  return (
    <div className="flex flex-col gap-6">
      <title>{title}</title>
      <div className="flex flex-col items-start gap-2">
        {badge}
        <div className="flex w-full flex-wrap items-baseline justify-between gap-x-6">
          <PageTitle pending={headingPending}>{heading}</PageTitle>
          {aside}
        </div>
        {lead ? <div className="text-lg text-muted-foreground">{lead}</div> : null}
      </div>
      {children}
    </div>
  )
}
