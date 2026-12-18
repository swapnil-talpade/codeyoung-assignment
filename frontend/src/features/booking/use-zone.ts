import { useCallback } from "react"
import { useSearchParams } from "react-router"

import { detectZone } from "@/lib/zones"

/**
 * The zone times are shown in: the parent's choice from the URL (?tz=), so a shared link
 * or a refresh keeps it, or else the browser's own zone.
 */
export function useZone(): [string, (zone: string) => void] {
  const [params, setParams] = useSearchParams()
  const zone = params.get("tz") || detectZone()

  const setZone = useCallback(
    (next: string) => {
      setParams(
        (current) => {
          const updated = new URLSearchParams(current)
          updated.set("tz", next)
          return updated
        },
        { replace: true },
      )
    },
    [setParams],
  )

  return [zone, setZone]
}
