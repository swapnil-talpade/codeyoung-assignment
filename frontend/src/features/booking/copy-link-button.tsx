import { useEffect, useState } from "react"
import { CheckIcon, CopyIcon } from "lucide-react"

import { useAnnounce } from "@/components/announce-context"
import { Button } from "@/components/ui/button"

type CopyState = "idle" | "copied" | "failed"

const CONFIRMATION_MS = 3000

export function CopyLinkButton({ link }: { link: string }) {
  const [state, setState] = useState<CopyState>("idle")
  const announce = useAnnounce()

  useEffect(() => {
    if (state !== "copied") return
    const timer = window.setTimeout(() => setState("idle"), CONFIRMATION_MS)
    return () => window.clearTimeout(timer)
  }, [state])

  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setState("copied")
      announce("Class link copied.")
    } catch {
      setState("failed")
    }
  }

  return (
    <>
      <Button variant="outline" onClick={() => void copy()}>
        {state === "copied" ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
        {state === "copied" ? "Copied" : "Copy link"}
      </Button>
      {state === "failed" ? (
        <p role="alert" className="basis-full text-sm font-semibold text-destructive">
          Your browser didn't let us copy. Select the link above and copy it yourself.
        </p>
      ) : null}
    </>
  )
}
