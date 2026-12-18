import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Slot } from "radix-ui"

const textLinkVariants = cva(
  "rounded-sm decoration-1 underline-offset-4 hover:underline hover:decoration-2",
  {
    variants: {
      tone: {
        /** Pen blue and underlined: plainly a link. */
        link: "text-link underline",
        /** Ink, underlined on hover: the site's name in the header. */
        ink: "text-foreground",
      },
      size: {
        /** Inside a sentence. */
        inline: "",
        /** Standing on its own: a 44px touch target. */
        target: "inline-flex min-h-11 items-center",
      },
    },
    defaultVariants: {
      tone: "link",
      size: "inline",
    },
  }
)

/** Use asChild to style a router Link. */
function TextLink({
  className,
  tone,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"a"> &
  VariantProps<typeof textLinkVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "a"

  return (
    <Comp
      data-slot="text-link"
      className={cn(textLinkVariants({ tone, size }), className)}
      {...props}
    />
  )
}

export { TextLink }
