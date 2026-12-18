import { useMemo, useState } from "react"
import { ChevronsUpDownIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { canonicalZone, COMMON_ZONES, otherZones, placeName, type ZoneOption } from "@/lib/zones"

interface ZonePickerProps {
  zone: string
  onChange: (zone: string) => void
}

/** A searchable list: the common zones first, then every zone the browser knows. */
export function ZonePicker({ zone, onChange }: ZonePickerProps) {
  const [open, setOpen] = useState(false)
  const place = placeName(zone)

  function select(next: string) {
    setOpen(false)
    if (next !== canonicalZone(zone)) onChange(next)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      {/* The trigger gets aria-haspopup, aria-expanded and aria-controls from Radix. */}
      <PopoverTrigger asChild>
        <Button variant="outline" size="compact" aria-label={`Time zone: ${place}`}>
          {place}
          <ChevronsUpDownIcon aria-hidden className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label="Choose a time zone" className="w-[min(22rem,calc(100vw-2rem))]">
        <ZoneOptions current={canonicalZone(zone)} onSelect={select} />
      </PopoverContent>
    </Popover>
  )
}

function ZoneOptions({ current, onSelect }: { current: string; onSelect: (zone: string) => void }) {
  // Built when the list opens, not on every render of the page.
  const others = useMemo(() => otherZones(), [])

  return (
    // cmdk names its input from this label, which it renders visually hidden.
    <Command label="Search time zones">
      <CommandInput placeholder="Search for a city or region" />
      <CommandList>
        <CommandEmpty>No time zone matches that. Try a city near you.</CommandEmpty>
        <CommandGroup heading="Common time zones">
          {COMMON_ZONES.map((option) => (
            <ZoneItem key={option.zone} option={option} current={current} onSelect={onSelect} />
          ))}
        </CommandGroup>
        <CommandGroup heading="All time zones">
          {others.map((option) => (
            <ZoneItem key={option.zone} option={option} current={current} onSelect={onSelect} />
          ))}
        </CommandGroup>
      </CommandList>
    </Command>
  )
}

interface ZoneItemProps {
  option: ZoneOption
  current: string
  onSelect: (zone: string) => void
}

function ZoneItem({ option, current, onSelect }: ZoneItemProps) {
  return (
    <CommandItem
      value={option.zone}
      keywords={[option.place, option.region]}
      data-checked={option.zone === current}
      onSelect={() => onSelect(option.zone)}
    >
      <span className="flex min-w-0 flex-col">
        <span>{option.place}</span>
        {option.region ? (
          <>
            {/* "Boise, America" to a screen reader, not "BoiseAmerica". */}
            <span className="sr-only">,</span>{" "}
            <span className="text-sm text-muted-foreground">{option.region}</span>
          </>
        ) : null}
      </span>
    </CommandItem>
  )
}
