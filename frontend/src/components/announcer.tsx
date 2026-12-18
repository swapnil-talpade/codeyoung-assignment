import { useCallback, useState, type ReactNode } from "react"

import { AnnounceContext } from "@/components/announce-context"

/**
 * One polite live region for the whole app. A region only announces changes made after
 * it is in the page, so it is mounted once, up front, and messages are swapped into it.
 */
export function Announcer({ children }: { children: ReactNode }) {
  const [announcement, setAnnouncement] = useState({ id: 0, message: "" })

  const announce = useCallback((message: string) => {
    setAnnouncement((previous) => ({ id: previous.id + 1, message }))
  }, [])

  return (
    <AnnounceContext value={announce}>
      {children}
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {/* A new key replaces the node, so the same message twice is read twice. */}
        <p key={announcement.id}>{announcement.message}</p>
      </div>
    </AnnounceContext>
  )
}
