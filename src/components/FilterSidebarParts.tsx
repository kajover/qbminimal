import { useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { Check, ChevronDown, ChevronRight, Eye, EyeOff, Minus, Plus, X, type LucideIcon } from 'lucide-react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { useFocusReturn } from '@/hooks/useFocusReturn'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { SearchInput } from '@/components/SearchInput'
import { SlidingCount } from '@/components/SlidingCount'
import { useLongPress } from '@/hooks/useLongPress'
import { cn } from '@/lib/utils'
import { formatCount } from '@/lib/format'
import { keepOpenForNotices } from '@/lib/notices'
import { WIDE } from '@/lib/pageScroll'
import { t } from '@/i18n'

// The parts both filter sidebars are built from, on the torrent list and the Search page: folding
// sections with their own search field, choices with a tick box and a count, and the sheet that
// holds the sidebar on phones.

// What a section shows when its search matches nothing.
export const NothingMatches = () => <li className="px-2 py-1 text-sm text-muted-foreground">{t('Nothing matches')}</li>

// One choice: a tick box, its name and how many torrents it has, at the far end. Its actions, such
// as editing a category or starting its torrents, are in a menu that opens where it's right-clicked,
// or held on a touch screen, as in qui; there it starts with Hide these, which a hold does otherwise.
export function FilterItem({ label, icon: Icon, count, slides, checked, mixed, excluded, onToggle, onExclude, muted, menu, trailing, single }: {
  label: string; icon: LucideIcon; count?: number; checked: boolean; onToggle: (event: MouseEvent) => void; muted?: boolean
  // The count slides when it changes; not for one that changes with every refresh.
  slides?: boolean
  // The menu's items.
  menu?: ReactNode
  // Buttons after the row, such as a saved search's Stop and Delete.
  trailing?: ReactNode
  // Some of the torrents have it, not all: a dash, left as it is.
  mixed?: boolean
  // Hidden: the torrents it matches are left out. Set with Ctrl or Cmd and a click, or a long press.
  excluded?: boolean
  onExclude?: () => void
  // A saved view is one choice at a time: no tick box, just marked while it's in force.
  single?: boolean
}) {
  const row = useRef<HTMLLIElement>(null)
  // Where the menu opens, from the row's corner, while it's open.
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null)
  const point = useRef({ x: 0, y: 0 })
  const openMenu = (x: number, y: number) => {
    const box = row.current?.getBoundingClientRect()
    if (box) setMenuAt({ x: x - box.left, y: y - box.top })
  }
  // A finger held on the choice opens its menu, or without one excludes it; the click that ends the
  // hold does nothing more.
  const press = useLongPress(menu ? () => openMenu(point.current.x, point.current.y) : onExclude)
  return (
    <li
      ref={row}
      className={cn('group relative flex items-center rounded-md hover:bg-accent', single && checked && 'bg-secondary', menuAt && 'bg-accent')}
      onContextMenu={menu ? (e) => {
        e.preventDefault()
        // The keyboard's menu key gives no pointer, so the menu opens below the row instead.
        const box = e.currentTarget.getBoundingClientRect()
        if (e.clientX || e.clientY) openMenu(e.clientX, e.clientY)
        else openMenu(box.left + 8, box.bottom)
      } : undefined}
    >
      <button
        type="button" role={single ? undefined : 'checkbox'} aria-checked={single ? undefined : mixed ? 'mixed' : checked} aria-pressed={single ? checked : undefined}
        onClick={(e) => { if (!press.wasHeld()) onToggle(e) }}
        {...press.handlers}
        onPointerDown={(e) => { point.current = { x: e.clientX, y: e.clientY }; press.handlers.onPointerDown(e) }}
        onContextMenu={(e) => { if (!menu) press.handlers.onContextMenu(e) }}
        className="flex min-w-0 flex-1 touch-manipulation items-center gap-2 rounded-md px-2 py-1 text-start text-sm outline-hidden select-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {!single && (
          <span aria-hidden className={cn('flex size-4 shrink-0 items-center justify-center rounded-[4px] border', (checked || mixed) && 'border-primary bg-primary text-primary-foreground', excluded && 'border-destructive bg-destructive text-white')}>
            {checked && <Check className="size-3" />}
            {(excluded || mixed) && <Minus className="size-3" />}
          </span>
        )}
        <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        {/* The whole name on hover only where it's cut short; how choices work is on the section's title. */}
        <span className={cn('min-w-0 flex-1 truncate', muted && 'text-muted-foreground', excluded && 'text-muted-foreground line-through')} onPointerEnter={(e) => { const el = e.currentTarget; el.title = el.scrollWidth > el.clientWidth ? label : '' }}>{label}</span>
        {excluded && <span className="sr-only">{t('Hidden')}</span>}
        {count !== undefined && <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{slides ? <SlidingCount count={count} /> : count}</span>}
      </button>
      {trailing}
      {menu && (
        <DropdownMenu open={!!menuAt} onOpenChange={(open) => { if (!open) setMenuAt(null) }}>
          {/* A point where the menu was asked for, for it to open from. The focus it gets back belongs to the choice. */}
          <DropdownMenuTrigger asChild>
            <span aria-hidden tabIndex={-1} onFocus={() => row.current?.querySelector('button')?.focus()} className="pointer-events-none absolute size-0" style={{ left: menuAt?.x ?? 0, top: menuAt?.y ?? 0 }} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" aria-label={t('More actions for {name}', { name: label })}>
            {onExclude && (
              <>
                {/* With a mouse Ctrl or ⌘ and a click does this; a touch screen's hold opens this menu. */}
                <DropdownMenuItem className="pointer-fine:hidden" onClick={onExclude}>{excluded ? <><Eye />{t('Show again')}</> : <><EyeOff />{t('Hide these')}</>}</DropdownMenuItem>
                <DropdownMenuSeparator className="pointer-fine:hidden" />
              </>
            )}
            {menu}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </li>
  )
}

// The number in the sidebar's count: "200", or while some are filtered out "75 of 200". With none
// left it's just "0".
export const countOfAll = (shown: number, all: number) =>
  (shown > 0 && shown < all ? t('{part} of {whole}', { part: formatCount(shown), whole: formatCount(all) }) : formatCount(shown))

// The sidebar's title row: the title with the filter button beside it, and Clear filters at the end.
// Clear filters clears both kinds; its arrow offers clearing only one. The funnel adds a column filter. The header's sidebar button
// closes the sidebar, so it has no close button of its own.
export function SidebarHeader({ title, count, filterButton, sidebarFiltered, columnFiltered, onClearSidebar, onClearColumns }: {
  title: string
  // How many of all torrents or results show (countOfAll).
  count?: string
  filterButton: ReactNode
  sidebarFiltered: boolean
  columnFiltered: boolean
  onClearSidebar: () => void
  onClearColumns: () => void
}) {
  const any = sidebarFiltered || columnFiltered
  return (
    <div>
      <div className="flex items-center gap-1">
        <h3 className="truncate text-sm font-medium">{title}</h3>
        {filterButton}
        {/* Always there, greyed out while nothing is filtered. */}
        <div className="ms-auto flex shrink-0 items-center text-xs text-muted-foreground">
          <button type="button" disabled={!any} onClick={() => { if (sidebarFiltered) onClearSidebar(); if (columnFiltered) onClearColumns() }} className="rounded-s px-1 py-1 enabled:hover:text-foreground disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden">
            {t('Clear filters')}
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" disabled={!any} aria-label={t('Choose which filters to clear')} title={t('Choose which filters to clear')} className="rounded-e border-s px-1.5 py-1 self-stretch enabled:hover:text-foreground disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden">
                <ChevronDown className="size-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem disabled={!sidebarFiltered} onSelect={onClearSidebar}>{t('Clear sidebar filters')}</DropdownMenuItem>
              <DropdownMenuItem disabled={!columnFiltered} onSelect={onClearColumns}>{t('Clear column filters')}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {/* On a line of its own: beside the title it wouldn't fit in every language. */}
      {count && <p className="text-xs text-muted-foreground tabular-nums">{count}</p>}
    </div>
  )
}

export function Section({ id, title, icon: Icon, chosen, onClear, folded, onFold, onAdd, addLabel, action, search, onSearch, hint, children }: {
  id: string; title: string; icon: LucideIcon; chosen: number; folded: boolean; onFold: (id: string) => void; onAdd?: () => void; addLabel?: string
  // Clears this section's choices only, from its count, which shows an x under the pointer.
  onClear?: () => void
  // Another button in the title row, such as saving a view.
  action?: ReactNode
  // A field that narrows the section's choices by name.
  search?: string
  onSearch?: (text: string) => void
  // How its choices work, shown while the title is hovered.
  hint?: string
  children: ReactNode
}) {
  return (
    <section className="space-y-1">
      <div className="flex items-center gap-1">
        <button type="button" aria-expanded={!folded} onClick={() => onFold(id)} title={hint} className={cn('flex min-w-0 items-center gap-1 rounded-md py-1 text-xs font-medium tracking-wide text-muted-foreground uppercase hover:text-foreground', !(chosen > 0 && onClear) && 'flex-1')}>
          <ChevronRight className={cn('size-3.5 shrink-0 transition-transform', !folded && 'rotate-90')} />
          <Icon aria-hidden className="size-3.5 shrink-0" />
          <span className="truncate">{title}</span>
          {chosen > 0 && !onClear && <span className="rounded-full bg-primary px-1.5 text-[0.7rem] leading-4 text-primary-foreground normal-case"><SlidingCount count={chosen} /></span>}
        </button>
        {chosen > 0 && onClear && (
          <button type="button" onClick={onClear} aria-label={t('Clear the {section} filter', { section: title })} title={t('Clear the {section} filter', { section: title })} className="group/clear me-auto flex h-4 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[0.7rem] leading-4 text-primary-foreground tabular-nums hover:bg-destructive focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden">
            <span className="group-hover/clear:hidden group-focus-visible/clear:hidden"><SlidingCount count={chosen} /></span>
            <X aria-hidden className="hidden size-3 group-hover/clear:block group-focus-visible/clear:block" />
          </button>
        )}
        {action}
        {onAdd && (
          <Button type="button" variant="ghost" size="icon" className="size-7" aria-label={addLabel} title={addLabel} onClick={onAdd}>
            <Plus className="size-4" />
          </Button>
        )}
      </div>
      {!folded && onSearch && (
        <SearchInput aria-label={t('Search {section}', { section: title })} placeholder={t('Search {section}', { section: title })} value={search ?? ''} onValueChange={onSearch} inputClassName="h-7 text-sm" />
      )}
      {!folded && <ul className="space-y-px">{children}</ul>}
    </section>
  )
}

// Where the list is on screen, for the sheet over it: from the list column's top down to where the
// table ends at its largest (FILL_BOTTOM), however few rows or results there are, and to the end edge
// of the table or cards, which on phones reach past the column (`data-list-edge`). Kept below the
// header, and followed while the page scrolls or resizes.
function useListBox(list: HTMLElement | null | undefined, open: boolean): CSSProperties | undefined {
  const [box, setBox] = useState<CSSProperties>()
  useLayoutEffect(() => {
    if (!open || !list) return
    const measure = () => {
      const column = list.getBoundingClientRect()
      const edges = [...list.querySelectorAll('[data-list-edge]')].map(edge => edge.getBoundingClientRect()).filter(edge => edge.height > 0)
      // Without a table yet (no search results), where it would be: 8px past the column on phones.
      const past = window.innerWidth < 640 ? 8 : 0
      const right = edges.length ? Math.max(...edges.map(edge => edge.right)) : column.right + past
      const left = edges.length ? Math.min(...edges.map(edge => edge.left)) : column.left - past
      const rtl = getComputedStyle(list).direction === 'rtl'
      const end = rtl ? left : window.innerWidth - right
      setBox({
        top: `max(${column.top}px, var(--header-height, calc(3rem + 1px + env(safe-area-inset-top))))`,
        // Where the table ends at its largest: above the tab bar and selection bar, or in the wide
        // layout (an upright tablet) 16px above the window's bottom, as the lists end there.
        bottom: window.matchMedia(WIDE).matches ? '1rem' : 'calc(var(--bottom-nav-height, 0px) + var(--selection-bar-gap, 0.25rem))',
        insetInlineEnd: end,
        '--sheet-end': `${end}px`,
      } as CSSProperties)
    }
    measure()
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [list, open])
  return box
}

// On phones the sidebar slides in over the list, under the filter button, as tall as the list and
// at its end edge, like the sidebar beside it on wider screens.
// As wide as the sidebar beside the list on wider screens (w-72), with the clear edge of every popup.
// A list with its filters on its end side: beside it in a sticky sidebar where it fits
// (`sideBySide`), over it as a sheet on phones. `column` is the list's own box, which the sheet
// lines up with. Torrents and Search lay out this way.
export function FilterLayout({ sideBySide, open, sheetOpen = open, onSheetOpenChange, column, sidebar, children }: {
  sideBySide: boolean
  open: boolean
  sheetOpen?: boolean
  onSheetOpenChange: (open: boolean) => void
  column: HTMLElement | null
  sidebar: ReactNode
  children: ReactNode
}) {
  // On a small tablet held sideways the sidebar is a little narrower, which leaves room for two cards.
  return (
    <div className={cn('frame:flex frame:min-h-0 frame:flex-1', open && sideBySide && 'flex items-start gap-4 frame:items-stretch')}>
      {!sideBySide && <FilterSheet open={sheetOpen} onOpenChange={onSheetOpenChange} list={column}>{sidebar}</FilterSheet>}
      {children}
      {open && sideBySide && (
        // No text here is selectable: a double click on a filter marked the title of another section.
        <aside aria-label={t('Filters')} className="select-none sticky top-0 max-h-[calc(100dvh-var(--header-height,3rem)-2rem)] w-66 shrink-0 min-[1048px]:w-72 overflow-y-auto rounded-xl border bg-card p-3 window-scroll:top-[calc(var(--header-height,3rem)+1rem)] window-scroll:max-h-[calc(100dvh-var(--header-height,3rem)-var(--bottom-nav-height,0px)-2rem)]">
          {/* Sticks at the top of the scrolling area, whose own padding already leaves the gap; an
              offset would add to it and push the sidebar below what's beside it. Where the window
              scrolls, it sticks below the header, which lies over the page. */}
          {sidebar}
        </aside>
      )}
    </div>
  )
}

export function FilterSheet({ open, onOpenChange, list, children }: { open: boolean; onOpenChange: (open: boolean) => void; list?: HTMLElement | null; children: ReactNode }) {
  const box = useListBox(list, open)
  const { note, giveBack } = useFocusReturn()
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        {/* Not greyed out behind: the overlay only catches taps outside, which close it. */}
        <DialogPrimitive.Overlay data-covers-page className="fixed inset-0 z-50" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          // On the sheet itself, so the keyboard goes on in it: in its search field, a phone's own would open.
          onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).focus() }}
          onCloseAutoFocus={giveBack}
          onInteractOutside={keepOpenForNotices}
          style={box}
          // It slides past the screen's edge, not just its own width: it sits a little way in, and its
          // border stood there for a moment before it was gone. Faster towards the end for the same reason.
          className="select-none fixed inset-y-0 end-0 z-50 w-72 max-w-[85vw] overflow-y-auto rounded-dialog border bg-popover p-3 outline-hidden popup [--sheet-away:calc(100%+var(--sheet-end,0px))] rtl:[--sheet-away:calc(-100%-var(--sheet-end,0px))] data-[state=open]:animate-in data-[state=open]:ease-out data-[state=open]:[--tw-enter-translate-x:var(--sheet-away)] data-[state=closed]:animate-out data-[state=closed]:ease-in data-[state=closed]:[--tw-exit-translate-x:var(--sheet-away)]"
        >
          <DialogPrimitive.Title className="sr-only">{t('Filters')}</DialogPrimitive.Title>
          {note}
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
