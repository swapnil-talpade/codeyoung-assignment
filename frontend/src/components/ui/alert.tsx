import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

// A note in the margin: ink for information, red pen for something that went wrong.
const alertVariants = cva(
  "group/alert grid w-full gap-1 rounded-md border border-l-4 border-border bg-card px-4 py-3 text-left text-base text-card-foreground",
  {
    variants: {
      variant: {
        note: "border-l-foreground",
        error: "border-l-destructive",
      },
    },
    defaultVariants: {
      variant: "note",
    },
  }
)

/** An error is announced the moment it appears. A note is not, unless given a role. */
function Alert({
  className,
  variant = "note",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
  return (
    <div
      data-slot="alert"
      data-variant={variant}
      role={variant === "error" ? "alert" : undefined}
      className={cn(alertVariants({ variant }), className)}
      {...props}
    />
  )
}

function AlertTitle({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <p
      data-slot="alert-title"
      className={cn(
        "font-semibold group-data-[variant=error]/alert:text-destructive",
        className
      )}
      {...props}
    />
  )
}

function AlertDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-description"
      className={cn("flex flex-col gap-3 text-pretty", className)}
      {...props}
    />
  )
}

export { Alert, AlertTitle, AlertDescription }
