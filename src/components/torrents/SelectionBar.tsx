import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { Tooltip } from '@/components/ui/tooltip'
import { SlidingCount } from '@/components/SlidingCount'
import type { MenuEntry } from './bulkActions'
import { withKeys } from '@/lib/shortcutKeys'
import type { Tone } from '@/lib/tones'
import { t } from '@/i18n'

// The bar of actions for what's selected: torrents, or search results. Phones: where a thumb reaches, just above the tab
// bar, or where the tab bar would be when it's off; on tablets as wide as the tab bar. The buttons
// sit at the end, Delete last. No margin from the page's spacing, which would lift it off the tab
// bar. In the header where it fits, as always on wide screens, in the middle of the window, so the
// list below doesn't move when a torrent is selected.
// A pinned action's button (size-8), in rem: the chosen text size changes its pixels. The bar's gap
// comes on top.
const PINNED_BUTTON = 2

// An icon with its label on hover. One that isn't possible now is greyed out and does nothing, but
// by aria-disabled, as a disabled button shows no label.
export function BarButton({ label, keys, pressed, disabled = false, tone, onClick, children }: {
  label: string
  keys?: string
  pressed?: boolean
  disabled?: boolean
  tone?: Tone
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Tooltip label={keys ? withKeys(label, keys) : label}>
      <Button variant={pressed ? 'secondary' : 'ghost'} size="icon" tone={tone} className={cn('size-8 shrink-0', disabled && 'cursor-default opacity-50 hover:bg-transparent hover:text-current dark:hover:bg-transparent')} aria-label={label} aria-pressed={pressed} aria-disabled={disabled || undefined} onClick={disabled ? undefined : onClick}>
        {children}
      </Button>
    </Tooltip>
  )
}

// How much narrower the header's buttons can get: only the search field among them has a least width.
function narrowable(buttons: Element | null): number {
  return [...buttons?.children ?? []].reduce((sum, item) => {
    const least = parseFloat(getComputedStyle(item).minWidth)
    return least > 0 ? sum + Math.max(0, item.getBoundingClientRect().width - least) : sum
  }, 0)
}

export function SelectionBar({ label, count, total, pinned = [], inHeader, centered = true, onWidth, onPlace, leading, trailing }: {
  // What the bar acts on, for screen readers.
  label: string
  count: number
  // How many match, of which `count` are selected.
  total: number
  // Actions pinned from a More menu, shown as icons where they fit.
  pinned?: MenuEntry[]
  // In the header bar, or else above the bottom edge.
  inHeader: boolean
  // In the header, centred on it; else, where that would cover the title or the buttons, centred
  // in the room between them. It never scrolls sideways: pinned actions that don't fit stay in More.
  centered?: boolean
  // How wide its buttons need it, so the header can tell whether it fits.
  onWidth: (width: number) => void
  // Told where it went, for the room the page keeps below it.
  onPlace: (inHeader: boolean) => void
  // Buttons that always show, before and after the pinned ones.
  leading?: ReactNode
  trailing?: ReactNode
}) {
  const bar = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { onPlace(inHeader) }, [inHeader, onPlace])
  // The room it keeps in the header (below) goes with it.
  useLayoutEffect(() => {
    const place = bar.current?.parentElement
    return () => { if (place) place.style.minWidth = '' }
  }, [inHeader])
  // Its buttons' own widths are the same wherever it sits, so the header's choice is stable.
  // Pinned actions that don't fit where it sits are left off (they're in More), so More and Delete
  // always stay in the bar rather than scrolling out of it. Each needs its button and some room.
  const withIcons = pinned.filter(entry => entry.icon)
  const [shown, setShown] = useState(withIcons.length)
  const visible = withIcons.slice(0, shown)
  useLayoutEffect(() => {
    const box = bar.current
    if (!box) return
    const measure = () => {
      // Hidden with the list behind a phone's maximized details, everything is 0 wide: it seemed to
      // fit in the header, didn't there, and went back, forever. The observer measures it once it shows.
      if (!box.getBoundingClientRect().width) return
      const style = getComputedStyle(box)
      const items = [...box.children] as HTMLElement[]
      const gap = parseFloat(style.columnGap) || 0
      const drawn = items.reduce((sum, item) => sum + item.getBoundingClientRect().width, 0) + gap * Math.max(items.length - 1, 0) + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight)
      // What it needs with every pinned action, whether shown or not, so where it goes doesn't
      // depend on how many fit there. The button's real size matters: with a wrong one the sum
      // changed with the number shown, and the bar went back and forth between its places forever.
      const perAction = PINNED_BUTTON * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) + gap
      const base = drawn - visible.length * perAction
      // The hundredth is for rounding, which could tip the sum either way.
      const needed = Math.ceil(base + withIcons.length * perAction - 0.01)
      onWidth(needed)
      // Beside the header's search field, that one narrows for as many of the actions as it can make
      // room for, and for the rest of the bar in any case (with larger text).
      if (inHeader && box.parentElement) {
        // Without the room kept so far, or it would hold on to it in a window made narrower.
        box.parentElement.style.minWidth = ''
        const available = box.parentElement.clientWidth + narrowable(box.parentElement.nextElementSibling)
        const fitting = Math.max(0, Math.min(withIcons.length, Math.floor((available - base + 0.01) / perAction)))
        box.parentElement.style.minWidth = centered ? '' : `${Math.ceil(base + fitting * perAction - 0.01)}px`
      }
      // In the header it may take the room between the title and the buttons; at the bottom, its own width.
      const room = inHeader ? box.parentElement?.clientWidth ?? 0 : box.clientWidth
      const fit = Math.max(0, Math.min(withIcons.length, Math.floor((room - base + 0.01) / perAction)))
      if (fit !== shown) setShown(fit)
    }
    const observer = new ResizeObserver(measure)
    for (const item of box.children) observer.observe(item)
    observer.observe(box)
    if (box.parentElement) observer.observe(box.parentElement)
    // The header's row too: with the room kept, its middle stays as wide when the window narrows.
    if (inHeader && box.parentElement?.parentElement) observer.observe(box.parentElement.parentElement)
    measure()
    return () => observer.disconnect()
  })
  return (
    <div
      ref={bar}
      role="toolbar"
      aria-label={label}
      className={cn(
        // The border of the buttons beside it in the header, without the bars' lit top edge (.glass comes after the utilities).
        'glass z-30 flex items-center border-border! shadow-none! dark:border-input!',
        inHeader
          ? cn('gap-2 rounded-xl px-1.5 py-0.5', centered ? 'wide:absolute wide:top-1/2 wide:left-1/2 wide:max-w-[calc(100vw-38rem)] wide:-translate-1/2' : 'max-w-full')
          // The count at the start and the buttons together at the end, spaced as on wide screens.
          : 'gap-2 fixed inset-x-3 bottom-[calc(var(--bottom-nav-height,4rem)+var(--selection-bar-gap,0.25rem))] mx-auto my-0 max-w-lg rounded-full p-1.5',
      )}
    >
      {/* Just the number, the same in every language and styled like the progress percentage; the
          words are its hover text and for screen readers. Its end padding matches the room inside
          an icon button, so it sits as far from Start as the buttons from each other. */}
      <span className={cn('ps-2 pe-2 text-xs whitespace-nowrap text-muted-foreground tabular-nums', !inHeader && 'me-auto')} title={t('{selected}/{total} selected', { selected: count, total })}>
        <span aria-hidden><SlidingCount count={count} /></span>
        <span className="sr-only">{t('{selected}/{total} selected', { selected: count, total })}</span>
      </span>
      {/* Icons only, like the other buttons, so the bar is as wide in every language. */}
      {leading}
      {visible.map(entry => {
        const Icon = entry.icon
        return Icon && (
          <BarButton key={entry.id} label={entry.label} keys={entry.keys} pressed={entry.pressed ?? entry.checked} disabled={entry.disabled} onClick={entry.onSelect}><Icon className="size-4" /></BarButton>
        )
      })}
      {trailing}
    </div>
  )
}
