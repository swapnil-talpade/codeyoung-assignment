import { Alert, AlertDescription } from "@/components/ui/alert"
import { SkeletonText } from "@/components/ui/skeleton"
import { ZonePicker } from "@/features/booking/zone-picker"
import { formatReadings, type ZoneReading } from "@/lib/time"
import { placeName } from "@/lib/zones"

interface ZoneLineProps {
  /** The zone the times on screen are in. */
  zone: string
  readings: ZoneReading[]
  /** The times are still loading, so the server has not said how the zone reads yet. */
  pending?: boolean
  /** A zone the server could not use, so the times fell back to `zone`. */
  rejectedZone: string | null
  onChange: (zone: string) => void
}

/** "Times are in [New York] time, EDT (UTC−4)": place, abbreviation and offset together. */
export function ZoneLine({
  zone,
  readings,
  pending = false,
  rejectedZone,
  onChange,
}: ZoneLineProps) {
  const marks = formatReadings(readings)

  return (
    <div className="flex flex-col gap-3">
      {/* Separate pieces, so a narrow screen breaks the line between them. Each carries
          its own space after it, a word space where the sentence simply runs on. */}
      <p className="flex flex-wrap items-center gap-y-1">
        <span className="mr-2">Times are in</span>
        <span className="mr-2">
          <ZonePicker zone={zone} onChange={onChange} />
        </span>
        <span className="mr-1">{marks || pending ? "time," : "time"}</span>
        {marks ? (
          <span>{marks}</span>
        ) : pending ? (
          <span>
            <SkeletonText />
          </span>
        ) : null}
      </p>
      {rejectedZone ? (
        <Alert>
          <AlertDescription>
            <p>
              We couldn't use the time zone “{rejectedZone}”, so times are shown in{" "}
              {placeName(zone)} time. Choose your own time zone if that's not where you are.
            </p>
          </AlertDescription>
        </Alert>
      ) : null}
    </div>
  )
}
