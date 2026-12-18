import { createContext, useContext } from "react"

export const AnnounceContext = createContext<(message: string) => void>(() => {})

/** Reads a short message out to screen readers, for a change they would not otherwise hear. */
export function useAnnounce(): (message: string) => void {
  return useContext(AnnounceContext)
}
