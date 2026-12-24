import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { TONES, type Tone } from "@/lib/tones"
import { cn } from "@/lib/utils"

const PILLS: ("default" | "destructive" | "outline")[] = ["default", "destructive", "outline"]

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-hidden focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90",
        destructive:
          "bg-destructive text-white hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40 dark:bg-destructive/60",
        outline:
          "border bg-background hover:bg-accent hover:text-accent-foreground dark:bg-input/30 dark:border-input dark:hover:bg-input/70",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-muted-hover",
        // An outlined button while what it opens shows. The border stays, unseen: without it, the dot
        // in the button's corner would move by its width.
        open: "border border-transparent bg-secondary text-secondary-foreground hover:bg-muted-hover",
        ghost:
          "hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-9 px-4 py-2 has-[>svg]:px-3",
        xs: "h-6 gap-1 rounded-md px-2 text-xs has-[>svg]:px-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 rounded-md gap-1.5 px-3 has-[>svg]:px-2.5",
        lg: "h-10 rounded-md px-6 has-[>svg]:px-4",
        icon: "size-9",
        "icon-xs": "size-6 rounded-md [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8",
        "icon-lg": "size-10",
      },
    },
    // Text buttons have round ends, with a little more room beside the text. The corners are half a
    // one-line button's height rather than "full", so one whose text wraps doesn't become an oval.
    // Icon buttons, and ghost buttons (menus, tabs), keep the plain corners.
    compoundVariants: [
      { variant: PILLS, size: "default", className: "rounded-[1.125rem] has-[>svg]:px-3.5" },
      { variant: PILLS, size: "xs", className: "rounded-[0.75rem] px-2.5 has-[>svg]:px-2" },
      { variant: PILLS, size: "sm", className: "rounded-[1rem] px-3.5 has-[>svg]:px-3" },
      { variant: PILLS, size: "lg", className: "rounded-[1.25rem] has-[>svg]:px-5" },
    ],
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
  tone,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
    // The action's own color, shown on hover.
    tone?: Tone
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }), tone && TONES[tone])}
      {...props}
    />
  )
}

export { Button, buttonVariants }
