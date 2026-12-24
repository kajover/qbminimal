import { ArrowDown, ArrowUp, ArrowUpDown, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { textWidth } from '@/components/TableColumns'
import { cn } from '@/lib/utils'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { t } from '@/i18n'

// Sorting in the details tabs' lists: a menu of the fields behind the arrows, and column titles
// that sort when clicked. Picking the sorted field again turns the order around.
export interface ListSort<F extends string> {
  field: F
  descending: boolean
}

// For screen readers, on the column's title.
export const ariaSort = <F extends string>(sort: ListSort<F> | null, field: F) => (sort?.field !== field ? undefined : sort.descending ? 'descending' : 'ascending')

export function nextSort<F extends string>(sort: ListSort<F>, field: F, descendingFirst = false): ListSort<F> {
  return { field, descending: field === sort.field ? !sort.descending : descendingFirst }
}

// A column's width in the details' tables, in rem: at least `rem`, and up to what its title needs in
// this language with its arrow, as far as the table (in a @container) has room to spare over 40rem.
export function titleWidth(label: string, rem: number) {
  // The letters are 0.3px apart; the cell's padding is 16px and the arrow 16px.
  const needed = Math.ceil(textWidth(label.toLocaleUpperCase(), 12) + label.length * 0.3 + 34) / 16
  return { width: needed <= rem ? `${rem}rem` : `clamp(${rem}rem, ${rem}rem + (100cqw - 40rem) / 4, ${needed}rem)` }
}

// The sort menu of every list of cards: the details' tabs, the torrent cards and Search's.
// `onReset` goes back to the list's own order; it's greyed out while that's the order shown
// (`isDefault`). Without `marked`, no field has an arrow (the default order isn't picked yet).
// `large` is the header buttons' size.
export function SortMenu<F extends string>({ fields, sort, onSort, onReset, isDefault, marked = true, large }: {
  fields: (readonly [F, string])[]
  sort: ListSort<F>
  onSort: (field: F) => void
  onReset?: () => void
  isDefault?: boolean
  marked?: boolean
  large?: boolean
}) {
  const arrow = sort.descending ? '↓' : '↑'
  const label = t('Sort: {column}', { column: fields.find(([field]) => field === sort.field)?.[1] ?? '' })
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="icon" className={large ? 'size-8' : 'size-7'} aria-label={label} title={`${label} ${arrow}`}>
          <ArrowUpDown className={large ? 'size-4' : 'size-3.5'} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[60vh] overflow-y-auto">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{t('Sort by')}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {fields.map(([field, name]) => (
          <DropdownMenuItem key={field} onClick={() => onSort(field)}>
            {name} {marked && sort.field === field && arrow}
          </DropdownMenuItem>
        ))}
        {onReset && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled={isDefault} onClick={onReset}><RotateCcw />{t('Reset sorting')}</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// A column title that sorts by its column, with an arrow while it does. On phones it's only a
// title: the sort button does it there, and small titles are hard to hit.
export function SortTitle<F extends string>({ field, sort, onSort, children, className }: { field: F; sort: ListSort<F>; onSort: (field: F) => void; children: string; className?: string }) {
  const sorted = sort.field === field
  const wide = useMediaQuery('(min-width: 640px)')
  if (!wide) return <span className={cn('block truncate uppercase', className)}>{children}</span>
  return (
    <button
      type="button"
      onClick={() => onSort(field)}
      title={t('Sort by {label}', { label: children })}
      className={cn('inline-flex max-w-full items-center gap-1 align-bottom whitespace-nowrap uppercase hover:text-foreground', sorted && 'text-foreground', className)}
    >
      {/* Cut only where the column has no room to grow, and then its arrow still shows. */}
      <span className="truncate">{children}</span>
      {sorted && (sort.descending ? <ArrowDown className="size-3 shrink-0" /> : <ArrowUp className="size-3 shrink-0" />)}
    </button>
  )
}
