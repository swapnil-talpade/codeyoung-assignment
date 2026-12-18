import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

// A mentor's day has as many seats as the daily cap allows. A booked seat holds a
// class; an open one is drawn as an empty dashed outline so the cap is visible.
const seatVariants = cva("flex flex-col gap-1 rounded-md border", {
  variants: {
    state: {
      booked: "border-input bg-card p-4",
      completed: "border-border bg-muted p-4",
      open: "min-h-14 justify-center border-dashed border-input px-4 py-3 text-muted-foreground",
    },
  },
  defaultVariants: {
    state: "booked",
  },
})

function Seat({
  className,
  state = "booked",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof seatVariants>) {
  return (
    <div
      data-slot="seat"
      data-state={state}
      className={cn(seatVariants({ state }), className)}
      {...props}
    />
  )
}

export { Seat }
