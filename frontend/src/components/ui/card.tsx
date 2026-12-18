import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

// A white sheet laid on the paper: a hairline edge, no shadow.
const cardVariants = cva(
  "rounded-lg border border-border bg-card text-card-foreground",
  {
    variants: {
      padding: {
        default: "p-4 sm:p-6",
        none: "",
      },
    },
    defaultVariants: {
      padding: "default",
    },
  }
)

function Card({
  className,
  padding,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof cardVariants>) {
  return (
    <div
      data-slot="card"
      className={cn(cardVariants({ padding }), className)}
      {...props}
    />
  )
}

export { Card }
