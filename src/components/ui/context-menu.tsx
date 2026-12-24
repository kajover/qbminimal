import * as React from "react"
import { CheckIcon, ChevronRightIcon } from "lucide-react"
import { ContextMenu as ContextMenuPrimitive } from "radix-ui"

import { menuOpeners } from "@/lib/menuOpeners"
import { TONES, type Tone } from "@/lib/tones"
import { cn } from "@/lib/utils"

// The right-click menu, styled like the dropdown menus.
const panel = "bg-popover text-popover-foreground z-50 min-w-[10rem] overflow-x-hidden overflow-y-auto rounded-menu border p-1 popup-glow"
const row = "focus:bg-accent focus:text-accent-foreground data-[state=open]:bg-accent [&_svg:not([class*='text-'])]:text-muted-foreground relative flex cursor-pointer items-center gap-2 rounded-menu-item px-2 py-1.5 text-sm outline-hidden select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"

const ContextMenu = ContextMenuPrimitive.Root
const ContextMenuTrigger = ContextMenuPrimitive.Trigger
const ContextMenuSub = ContextMenuPrimitive.Sub

// Noted as the menu is drawn, before it takes the focus itself.
function NoteOpener() {
  const [opener] = React.useState(() => document.activeElement)
  return <span hidden ref={(element) => { const menu = element?.closest('[role="menu"]'); if (menu) menuOpeners.set(menu, opener) }} />
}

// Radix opens the menu beside the pointer and can turn it to the other side, but never moves it
// along: in a narrow window, with too little room on both sides, it ran off the screen.
const EDGE = 8
export function intoWindow(left: number, right: number, width: number): number {
  if (right > width - EDGE) return Math.max(width - EDGE - right, EDGE - left)
  return left < EDGE ? EDGE - left : 0
}
function moveIntoWindow(menu: HTMLElement | null) {
  if (!menu) return
  const { left, right } = menu.getBoundingClientRect()
  const by = intoWindow(left, right, window.innerWidth)
  if (by) menu.style.translate = `${by}px`
}

function ContextMenuContent({ className, children, ...props }: React.ComponentProps<typeof ContextMenuPrimitive.Content>) {
  const menu = React.useRef<HTMLDivElement>(null)
  // Radix takes this, though its types leave it out.
  const placed = { onPlaced: () => moveIntoWindow(menu.current) }
  return (
    <ContextMenuPrimitive.Portal>
      <ContextMenuPrimitive.Content
        ref={menu}
        {...placed}
        className={cn(panel, "max-h-(--radix-context-menu-content-available-height) origin-(--radix-context-menu-content-transform-origin)", className)}
        {...props}
      >
        <NoteOpener />
        {children}
      </ContextMenuPrimitive.Content>
    </ContextMenuPrimitive.Portal>
  )
}

function ContextMenuItem({ className, destructive, tone = destructive ? "red" : undefined, ...props }: React.ComponentProps<typeof ContextMenuPrimitive.Item> & { destructive?: boolean; tone?: Tone }) {
  return (
    <ContextMenuPrimitive.Item
      className={cn(row, destructive && "text-destructive", tone && TONES[tone], className)}
      {...props}
    />
  )
}

function ContextMenuCheckboxItem({ className, children, checked, ...props }: React.ComponentProps<typeof ContextMenuPrimitive.CheckboxItem>) {
  return (
    <ContextMenuPrimitive.CheckboxItem className={cn(row, "ps-8 pe-2", className)} checked={checked} {...props}>
      <span className="pointer-events-none absolute start-2 flex size-3.5 items-center justify-center">
        <ContextMenuPrimitive.ItemIndicator>
          <CheckIcon className="size-4" />
        </ContextMenuPrimitive.ItemIndicator>
      </span>
      {children}
    </ContextMenuPrimitive.CheckboxItem>
  )
}

function ContextMenuLabel({ className, ...props }: React.ComponentProps<typeof ContextMenuPrimitive.Label>) {
  return <ContextMenuPrimitive.Label className={cn("max-w-64 truncate px-2 py-1.5 text-xs font-medium text-muted-foreground", className)} {...props} />
}

function ContextMenuSeparator({ className, ...props }: React.ComponentProps<typeof ContextMenuPrimitive.Separator>) {
  return <ContextMenuPrimitive.Separator className={cn("bg-border -mx-1 my-1 h-px", className)} {...props} />
}

function ContextMenuSubTrigger({ className, children, ...props }: React.ComponentProps<typeof ContextMenuPrimitive.SubTrigger>) {
  return (
    <ContextMenuPrimitive.SubTrigger className={cn(row, className)} {...props}>
      {children}
      <ChevronRightIcon className="ms-auto rtl:rotate-180" />
    </ContextMenuPrimitive.SubTrigger>
  )
}

function ContextMenuSubContent({ className, ...props }: React.ComponentProps<typeof ContextMenuPrimitive.SubContent>) {
  return (
    <ContextMenuPrimitive.Portal>
      <ContextMenuPrimitive.SubContent className={cn(panel, "origin-(--radix-context-menu-content-transform-origin)", className)} {...props} />
    </ContextMenuPrimitive.Portal>
  )
}

export {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
}
