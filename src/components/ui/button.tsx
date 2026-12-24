import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  // "button" is styled in index.css.
  "button inline-flex min-w-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-transparent text-center font-semibold transition-[background-color,border-color,color,scale] duration-150 active:scale-[0.97] disabled:cursor-default disabled:opacity-40 disabled:active:scale-100 motion-reduce:active:scale-100 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
  {
    variants: {
      variant: {
        default: "bg-primary font-bold text-primary-foreground",
        secondary: "border-input bg-raised text-foreground",
        destructive: "bg-destructive font-bold text-white",
        ghost: "text-foreground",
        "ghost-destructive": "text-danger",
      },
      size: {
        default: "min-h-12 px-4 py-2",
        lg: "min-h-16 px-6 py-3 font-display text-2xl",
        icon: "size-12",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button }
