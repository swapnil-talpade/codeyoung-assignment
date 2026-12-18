import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"

interface LoadErrorProps {
  /** What could not be loaded, as a sentence: "We couldn't load times just now." */
  message: string
  onRetry: () => void
  retrying: boolean
}

export function LoadError({ message, onRetry, retrying }: LoadErrorProps) {
  return (
    <Alert variant="error">
      <AlertTitle>{message}</AlertTitle>
      <AlertDescription>
        <p>This is usually brief.</p>
        <div>
          <Button variant="outline" onClick={onRetry} disabled={retrying}>
            {retrying ? "Trying again…" : "Try again"}
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  )
}
