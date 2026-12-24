import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { SortMenu } from '@/components/torrents/DetailsSort'
import { compareText } from '@/lib/collate'
import { useRemembered } from '@/hooks/useRemembered'
import { pageScroller, WIDE } from '@/lib/pageScroll'
import { useDefaultView } from '@/hooks/useDefaultView'
import { useGrowingList } from '@/hooks/useGrowingList'
import { useRowWindow } from '@/hooks/useRowWindow'
import { createPortal } from 'react-dom'
import { ArrowDown, ArrowUp, CircleCheck, Copy, Download, ExternalLink, MoreVertical, TextCursorInput } from 'lucide-react'
import { copyAndSay } from '@/components/CopyButton'
import { Checkbox } from '@/components/ui/checkbox'
import { useLongPress } from '@/hooks/useLongPress'
import { ViewSwitch } from '@/components/ViewSwitch'
import { NEXT_VIEW } from '@/lib/listSettings'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { ColumnFilterButton, type FilterTarget } from '@/components/ColumnFilters'
import { ColumnsContextMenu, ColumnsMenu, type ColumnChoices } from '@/components/ColumnMenuItems'
import { canMeasureText, COMPACT_ROWS, fittedWidth, moveInOrder, textWidth, useColumnDrag, useColumnResize, useTitleScroll, TableEdge } from '@/components/TableColumns'
import { ContextMenu, ContextMenuTrigger } from '@/components/ui/context-menu'
import { searchFilterTargets } from '@/lib/searchFilters'
import { DEFAULT_SEARCH_HIDDEN, DEFAULT_SEARCH_SORT, FALLBACK_SEARCH_WIDTHS, loadSearchHidden, loadSearchOrder, loadSearchView, saveSearchOrder, SEARCH_SORT_KEYS, saveSearchView, loadSearchWidths, MIN_SEARCH_WIDTH, saveSearchHidden, saveSearchWidths, type ResizableSearchColumn as ResizableKey, type SearchSort, type SearchSortKey as SortKey, type SearchWidths } from '@/lib/searchSettings'
import { applyColumnFilters, type ColumnFilter, type ColumnFilters } from '@/lib/columnFilters'
import { countText, published, resultKey, SEARCH_FILTER_COLUMNS, sizeText } from '@/lib/searchFilters'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useAddedMatcher } from '@/hooks/useApi'
import { Tooltip } from '@/components/ui/tooltip'
import { ShortTime } from '@/components/ShortTime'
import { formatShortTime } from '@/lib/format'
import { webLink } from '@/lib/webLink'
import { textScale } from '@/lib/textSize'
import { cn } from '@/lib/utils'
import type { SearchResult } from '@/types'
import { t } from '@/i18n'


// qBittorrent's search plugins only report these, so columns like a tracker's freeleech or group can't be shown.
const COLUMNS: { key: SortKey; label: string; numeric?: boolean; className?: string; cell: (r: SearchResult) => ReactNode; text?: (r: SearchResult) => string }[] = [
  { key: 'fileName', get label() { return t('Name') }, className: 'truncate font-medium text-foreground', cell: r => r.fileName },
  { key: 'fileSize', get label() { return t('Size') }, numeric: true, cell: r => sizeText(r.fileSize) },
  { key: 'nbSeeders', get label() { return t('Seeds') }, numeric: true, className: 'text-green-600 dark:text-green-400', cell: r => countText(r.nbSeeders) },
  { key: 'nbLeechers', get label() { return t('Leeches') }, numeric: true, className: 'text-blue-600 dark:text-blue-400', cell: r => countText(r.nbLeechers) },
  { key: 'engineName', get label() { return t('Plugin') }, className: 'truncate', cell: r => r.engineName || '-' },
  { key: 'pubDate', get label() { return t('Published') }, numeric: true, className: 'truncate', cell: r => <ShortTime seconds={published(r)} />, text: r => formatShortTime(published(r)) },
]

const ACTIONS_WIDTH = 96
// The tick box column at the start, as on the torrent table.
const SELECT_WIDTH = 40
// The name never fits into less than this, so narrow screens scroll the table instead.
const MIN_NAME_WIDTH = 240
// Cell padding, and in the titles also the sort arrow and filter button beside the label.
const CELL_PADDING = 20
const TITLE_EXTRAS = 64

// Each column but the name as wide as its widest value among all the results, or its title, so
// widths don't change from page to page.
function fittedWidths(results: SearchResult[]): SearchWidths {
  // Without a canvas the columns keep their default widths.
  if (typeof document === 'undefined' || !canMeasureText()) return {}
  const family = getComputedStyle(document.body).fontFamily || 'sans-serif'
  const widths: SearchWidths = {}
  for (const column of COLUMNS) {
    if (column.key === 'fileName') continue
    let widest = textWidth(column.label, 14, 500, family) + TITLE_EXTRAS
    for (const result of results) {
      widest = Math.max(widest, textWidth(column.text?.(result) ?? String(column.cell(result)), 14, 400, family) + CELL_PADDING)
    }
    widths[column.key] = Math.max(MIN_SEARCH_WIDTH, Math.ceil(widest))
  }
  return widths
}


// Marks a result that's already among the torrents, so it isn't added twice.
function AddedMark() {
  return (
    <Tooltip label={t('Already added')}>
      <span role="img" aria-label={t('Already added')} className="me-1.5 inline-flex align-text-bottom text-green-600 dark:text-green-500"><CircleCheck className="size-4" /></span>
    </Tooltip>
  )
}

// Selected results, kept by the page, which adds them.
interface ResultSelection {
  selected: ReadonlySet<string>
  // With Shift, everything from the last one picked.
  toggle: (key: string, range: boolean) => void
  replace: (keys: string[]) => void
  clear: () => void
}

// A card in the list. As on the torrent cards: with a mouse a click ticks it; on touch screens a
// finger held on it starts ticking, and taps tick once some are ticked. Only its add icon asks to add it.
function ResultCard({ result, size, source, date, isSelected, ticking, added, links, onToggle }: {
  result: SearchResult
  // As far as their columns are shown: the size, then the plugin and date.
  size: string | false
  source?: string
  date?: number
  isSelected: boolean
  // A click or tap ticks it, and its box shows: always with a mouse, on touch screens once one is ticked.
  ticking: boolean
  added: boolean
  links: ReactNode
  onToggle: (key: string, range: boolean) => void
}) {
  const key = resultKey(result)
  // Results without a .torrent link can't be added, so they don't tick either.
  const toggle = (range: boolean) => { if (result.fileUrl) onToggle(key, range) }
  const press = useLongPress(result.fileUrl ? () => onToggle(key, false) : undefined)
  // For screen readers the tick box does the ticking; the card's text is the larger place to tap.
  const tap = { type: 'button', tabIndex: -1, 'aria-hidden': true, ...press.handlers, onClick: (e: MouseEvent) => { if (!press.wasHeld() && ticking) toggle(e.shiftKey) } } as const
  return (
    <li className={cn('rounded-xl border bg-card px-3 pt-2.5 pb-1.5', isSelected ? 'border-primary ring-1 ring-inset ring-primary' : 'list-card')}>
      {/* The name comes first and has the card's whole width; the buttons sit below it. */}
      <div className="flex items-center gap-2">
        {ticking && result.fileUrl && (
          <Checkbox aria-label={t('Select {name}', { name: result.fileName })} checked={isSelected} onClick={(e) => { e.preventDefault(); toggle(e.shiftKey) }} />
        )}
        {/* One line, clipped; hovering, or the add prompt, gives the whole name. */}
        <button {...tap} dir="auto" className="own-direction min-w-0 flex-1 truncate text-sm font-medium" title={result.fileName}>{added && <AddedMark />}{result.fileName}</button>
      </div>
      <div className="flex items-center gap-2">
        <button {...tap} className="min-w-0 flex-1 text-start text-xs text-muted-foreground tabular-nums">
          <span className="block truncate">{[size, t('{seeds} seeds · {leeches} leeches', { seeds: countText(result.nbSeeders), leeches: countText(result.nbLeechers) })].filter(Boolean).join(' · ')}</span>
          {(source || date) && <span className="block truncate">{source}{source && date && ' · '}{date && <ShortTime seconds={date} />}</span>}
        </button>
        <span className="-me-1.5 shrink-0">{links}</span>
      </div>
    </li>
  )
}

// Found torrents, sortable, 50 a page unless chosen otherwise: a table on wide screens and a list on phones.

export function SearchResults({ searchId, results, onAdd, onSearchText, toolbarSlot, filters, onFilterChange, selection, onShown }: {
  // The search shown: another one starts again at the top, sorted by seeds.
  searchId: number | null
  results: SearchResult[]
  onAdd: (result: SearchResult) => void
  // Puts a result's name in the search box, to search for it.
  onSearchText: (text: string) => void
  // The column filters, kept by the page so the sidebar can show and change them.
  filters: ColumnFilters
  onFilterChange: (id: string, filter: ColumnFilter | null) => void
  // Where the filter, columns or sort, and view buttons go: the page header's button row.
  toolbarSlot?: HTMLElement | null
  selection: ResultSelection
  // The results shown, in their order, which ranges and select all go by, and how many show in all.
  onShown: (keys: string[], count: number) => void
}) {
  // Each search starts with the most seeds first; a sort picked here lasts for this search, also
  // while another page shows.
  const [sort, setSort] = useRemembered<SearchSort>('search.sort', DEFAULT_SEARCH_SORT)
  // The sort shows in the titles once one is picked, but not in the default order (most seeds
  // first) before that, nor after a reset.
  const [sortShown, setSortShown] = useRemembered('search.sortShown', false)
  // Counts each new search, sort or filter, so the cards start again from their top.
  const [restarts, setRestarts] = useState(0)
  const restart = () => setRestarts(n => n + 1)
  // Reset here rather than by drawing the table anew, which made it flash between searches.
  const [shownSearch, setShownSearch] = useRemembered('search.shown', searchId)
  if (searchId !== shownSearch) {
    setShownSearch(searchId)
    setSort(DEFAULT_SEARCH_SORT)
    setSortShown(false)
    restart()
  }
  const [widths, setWidths] = useState(loadSearchWidths)
  const [hidden, setHiddenState] = useState(loadSearchHidden)
  const setHidden = (next: ResizableKey[]) => { setHiddenState(next); saveSearchHidden(next) }
  const toggleColumn = (key: ResizableKey) => setHidden(hidden.includes(key) ? hidden.filter(k => k !== key) : [...hidden, key])
  // Columns in the order they were dragged to.
  const [order, setOrderState] = useState(loadSearchOrder)
  const setOrder = (next: SortKey[]) => { setOrderState(next); saveSearchOrder(next) }
  const visible = order.map(key => COLUMNS.find(c => c.key === key)!).filter(c => c.key === 'fileName' || !hidden.includes(c.key))
  const shows = (key: ResizableKey) => !hidden.includes(key)

  // Like the torrent list: the table where it fits and cards on phones, unless one is picked.
  const wide = useMediaQuery(WIDE)
  const defaultView = useDefaultView()
  // In the frame (wide), only the list scrolls; elsewhere the window does.
  const framed = wide
  const [view, setViewState] = useState(loadSearchView)
  const shown = view ?? defaultView
  const showTable = shown !== 'cards'
  const compact = shown === 'compact'
  // Outside the frame the table scrolls on its own, so the page starts at its top: the cards'
  // scroll would otherwise leave the column titles above the screen.
  useEffect(() => { if (!framed && showTable) pageScroller().scrollTo(0, 0) }, [framed, showTable])
  // The next view after the one in effect, so two quick clicks go two steps. Back to following the
  // screen (null) when the next one is what the screen would show anyway.
  // The cards then start again from the first few, which draw at once (see the torrent list).
  const switchView = () => {
    setViewState(current => {
      const next = NEXT_VIEW[current ?? defaultView]
      return next === defaultView ? null : next
    })
    restart()
  }
  useEffect(() => { saveSearchView(view) }, [view])

  // Like the torrent table: a column is resized from its right edge, and the table scrolls sideways
  // when the columns are wider than the screen. Until then each fits its content and the name takes
  // the rest; once the name is resized, a filler column takes any room left over.
  const fitted = useMemo(() => fittedWidths(results), [results])
  const { data: addedMatch } = useAddedMatcher()
  const isAdded = (result: SearchResult) => addedMatch?.(result) ?? false
  // Widths are kept as at the default text size, and grow and shrink with the chosen one: the
  // buttons at the end no longer fit otherwise.
  const scale = textScale()
  const [tableWidth, setTableWidth] = useState(0)
  const frame = useRef<HTMLDivElement>(null)
  const head = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  // The table is only there once results arrive, so it's watched from then on. Measured before it's
  // first drawn, so the name doesn't show at a stand-in width for a frame, coming back to the page
  // or from the cards. Hidden behind the cards it measures 0, so the last width is kept.
  const hasResults = results.length > 0
  useLayoutEffect(() => {
    const box = frame.current
    if (!box) return
    const measure = () => { if (box.clientWidth > 0) setTableWidth(box.clientWidth) }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    return () => observer.disconnect()
  }, [hasResults, showTable])
  const saveWidth = (key: SortKey, width: number) => setWidths(current => {
    const next = { ...current, [key]: Math.max(MIN_SEARCH_WIDTH, Math.round(width / scale)) }
    saveSearchWidths(next)
    return next
  })
  const resize = useColumnResize<SortKey>({
    widthOf: (key): number => (key === 'fileName' && widths.fileName === undefined && tableWidth > 0
      ? Math.max(MIN_NAME_WIDTH * scale, tableWidth - others() - (ACTIONS_WIDTH + SELECT_WIDTH) * scale)
      : (widths[key] ?? fitted[key] ?? FALLBACK_SEARCH_WIDTHS[key]) * scale),
    minWidthOf: () => MIN_SEARCH_WIDTH * scale,
    onResize: saveWidth,
    // Double-clicking the edge fits the column to its widest value on this page, and to its title.
    onFit: key => {
      // Each row starts with its tick box.
      const index = visible.findIndex(c => c.key === key)
      const width = index < 0 ? null : fittedWidth(frame.current, index + 1)
      if (width) saveWidth(key, width)
    },
  })
  const widthOf: (key: SortKey) => number = resize.width
  // The other columns' widths, which the name's share of the table leaves room for.
  const others = (): number => visible.reduce((sum, c) => sum + (c.key === 'fileName' ? 0 : widthOf(c.key)), 0)
  const total = (SELECT_WIDTH + ACTIONS_WIDTH) * scale + visible.reduce((sum, c) => sum + widthOf(c.key), 0)
  const drag = useColumnDrag<SortKey>({ keys: visible.map(c => c.key), onMove: (key, target) => setOrder(moveInOrder(order, key, target)), busy: resize.busy })
  // The titles sit in a table of their own, so they stay in view below the header while the rows
  // scroll sideways along with them.
  const titleScroll = useTitleScroll(head, scroller)
  const colgroup = (
    <colgroup>
      <col style={{ width: SELECT_WIDTH * scale }} />
      {visible.map(c => <col key={c.key} style={{ width: widthOf(c.key) }} />)}
      <col style={{ width: ACTIONS_WIDTH * scale }} />
      {/* Takes any room left over, so the columns keep their widths. */}
      <col />
    </colgroup>
  )
  const setFilter = (id: string, filter: ColumnFilter | null) => {
    onFilterChange(id, filter)
    restart()
  }
  const targets = useMemo(() => new Map(searchFilterTargets(results).map((target): [string, FilterTarget] => [target.id, target])), [results])

  const sorted = useMemo(() => {
    const value = (r: SearchResult) => (sort.key === 'pubDate' ? published(r) : r[sort.key] ?? '')
    return [...applyColumnFilters(results, SEARCH_FILTER_COLUMNS, filters)].sort((a, b) => {
      const x = value(a)
      const y = value(b)
      const order = typeof x === 'number' && typeof y === 'number' ? x - y : compareText(String(x), String(y))
      return sort.desc ? -order : order
    })
  }, [results, sort, filters])

  // Ranges and select all go by the results shown, in their order.
  // Before it's drawn, so the sidebar's count never lags behind the list.
  useLayoutEffect(() => { onShown(sorted.filter(result => result.fileUrl).map(resultKey), sorted.length) }, [sorted, onShown])
  const { selected, toggle } = selection
  const shownSelected = useMemo(() => sorted.reduce((sum, result) => sum + (selected.has(resultKey(result)) ? 1 : 0), 0), [sorted, selected])
  const addable = useMemo(() => sorted.filter(result => result.fileUrl).length, [sorted])
  const allState: boolean | 'indeterminate' = shownSelected === 0 ? false : shownSelected >= addable ? true : 'indeterminate'
  // Tick boxes on the cards: always with a mouse, on touch screens once one is ticked.
  const mouse = useMediaQuery('(pointer: fine)')
  // As on the torrent table: with some ticked a click clears, the next one ticks all.
  const selectAll = () => (allState === false ? selection.replace(sorted.filter(result => result.fileUrl).map(resultKey)) : selection.clear())

  // The table draws only the rows in view; the cards draw in batches as the list scrolls.
  const rows = useRowWindow(scroller, showTable ? sorted.length : 0)
  const growing = useGrowingList(sorted, restarts)
  // Numbers start with the largest first, text from A.
  // A first pick of the default column, while its order isn't shown yet, shows it as it is.
  const sortBy = (key: SortKey) => {
    if (sortShown || sort.key !== key) setSort({ key, desc: sort.key === key ? !sort.desc : COLUMNS.find(c => c.key === key)?.numeric ?? false })
    setSortShown(true)
    restart()
  }
  const resetSort = () => { setSort(DEFAULT_SEARCH_SORT); setSortShown(false); restart() }
  const marked = (key: SortKey) => sortShown && sort.key === key


  const copy = (text: string, label: string) => void copyAndSay(text, label)
  // Smaller in the table, so its rows are as low as the torrent table's.
  const links = (result: SearchResult, inTable = false) => {
    const page = webLink(result.descrLink)
    return (
      <span className={cn('flex items-center', inTable ? 'gap-0.5' : 'gap-1')}>
        {result.fileUrl && (
          <Button variant="ghost" size="icon" tone="blue" className={inTable ? 'size-7' : 'size-8'} aria-label={t('Add {fileName}', { fileName: result.fileName })} title={t('Add')} onClick={(e) => { e.stopPropagation(); onAdd(result) }}>
            <Download className="size-4" />
          </Button>
        )}
        {page && (
          <Button variant="ghost" size="icon" className={inTable ? 'size-7' : 'size-8'} asChild>
            <a href={page} target="_blank" rel="noopener noreferrer" aria-label={t('Open its page')} title={t('Open its page')} onClick={(e) => e.stopPropagation()}><ExternalLink className="size-4" /></a>
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className={inTable ? 'size-7' : 'size-8'} aria-label={t('Actions for {label}', { label: result.fileName })} title={t('Actions')} onClick={(e) => e.stopPropagation()}>
              <MoreVertical className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
            <DropdownMenuItem onClick={() => copy(result.fileName, t('Name'))}><Copy />{t('Copy name')}</DropdownMenuItem>
            {result.fileUrl && <DropdownMenuItem onClick={() => copy(result.fileUrl, t('Download link'))}><Copy />{t('Copy download link')}</DropdownMenuItem>}
            {page && <DropdownMenuItem onClick={() => copy(page, t('Page address'))}><Copy />{t('Copy page address')}</DropdownMenuItem>}
            <DropdownMenuItem onClick={() => onSearchText(result.fileName)}><TextCursorInput />{t('Search for this name')}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </span>
    )
  }

  // The Columns menu, also opened by right-clicking a column title, as on the torrent list.
  const columnItems: ColumnChoices<SortKey> = {
    order,
    shown: (key: SortKey) => key === 'fileName' || shows(key as ResizableKey),
    locked: 'fileName',
    label: (key: SortKey) => COLUMNS.find(c => c.key === key)!.label,
    onToggle: (key: SortKey) => { if (key !== 'fileName') toggleColumn(key as ResizableKey) },
    onMove: (key: SortKey, target: SortKey) => setOrder(moveInOrder(order, key, target)),
  }
  // Puts the sort back too, as on the torrent list.
  const resetColumns = () => { setHidden(DEFAULT_SEARCH_HIDDEN); setWidths({}); saveSearchWidths({}); setOrder([...SEARCH_SORT_KEYS]); resetSort() }
  // Nothing to reset: Reset columns is greyed out.
  const columnsDefault = !sortShown && Object.keys(widths).length === 0 && order.join() === SEARCH_SORT_KEYS.join()
    && hidden.length === DEFAULT_SEARCH_HIDDEN.length && hidden.every(key => DEFAULT_SEARCH_HIDDEN.includes(key))

  // In the page's header, like the torrent list's buttons.
  const toolbar = (
    <>
        {/* As on the torrent list: columns or sort, then the view. The sidebar button follows. */}
        {showTable && <ColumnsMenu columns={columnItems} onReset={resetColumns} isDefault={columnsDefault} />}
        {/* The table sorts from its titles; the cards from here. */}
        <div className={cn('contents', showTable && 'hidden')}>
        {/* Like the torrent cards' sort: pick a column, and pick it again to reverse the order. */}
        <SortMenu
          large
          fields={COLUMNS.map(c => [c.key, c.label] as const)}
          sort={{ field: sort.key, descending: sort.desc }}
          onSort={sortBy}
          onReset={resetSort}
          isDefault={!sortShown}
          marked={sortShown}
        />
        </div>
        <ViewSwitch shown={shown} onNext={switchView} pageKey />
    </>
  )


  const placedToolbar = toolbarSlot ? createPortal(toolbar, toolbarSlot) : <div className="flex justify-end gap-1">{toolbar}</div>
  // Before a search, only the buttons.
  if (results.length === 0) return placedToolbar

  return (
    <div className="flex flex-col gap-2 frame:min-h-0">
      {placedToolbar}

      {/* Filters are added and listed in the sidebar; the table also filters from its titles. */}

      {sorted.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{t('No results match these filters')}</p>}

      {/* Outside the frame as tall as the screen below the search box (2.25rem and its 1rem gap),
          down to where the torrent table ends, so only the rows scroll. */}
      <div ref={frame} data-list-edge className={cn('relative flex min-h-0 flex-col rounded-xl border border-transparent bg-card max-sm:-mx-2 window-scroll:-mb-[calc(1rem-var(--selection-bar-gap,0.25rem))] window-scroll:max-h-[calc(100dvh-var(--header-height,calc(3rem+1px+env(safe-area-inset-top)))-var(--bottom-nav-height,0px)-var(--selection-bar-gap,0.25rem)-4.25rem)]', (!showTable || sorted.length === 0) && 'hidden')}>
        <TableEdge />
        <div
          ref={head}
          onScroll={titleScroll.onScroll}
          onFocus={titleScroll.onFocus}
          // Only the titles' own wheel: the right-click menu's bubbles here through React too.
          onWheel={(e) => { const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX; if (dx && scroller.current && e.currentTarget.contains(e.target as Node)) scroller.current.scrollLeft += dx }}
          // Placed, so the hidden "Actions" title stays inside it, not in the page, which it would widen.
          className="relative shrink-0 overflow-hidden rounded-t-xl border-b bg-card"
        >
          <table className="table-fixed text-sm tabular-nums" style={{ width: `max(100%, ${total}px)` }}>
            {colgroup}
            <ContextMenu>
            <ContextMenuTrigger asChild>
            <thead>
              <tr>
                <th className="sticky start-0 z-10 bg-card px-2 text-start align-middle">
                  <Tooltip label={allState === false ? t('Select all') : t('Clear selection')}>
                    <span className="flex w-fit">
                      <Checkbox aria-label={allState === false ? t('Select all') : t('Clear selection')} checked={allState} onCheckedChange={selectAll} />
                    </span>
                  </Tooltip>
                </th>
                {visible.map(c => {
                  const { className: dragClass, ...dragProps } = drag.titleProps(c.key)
                  return (
                    <th key={c.key} {...dragProps} className={cn('group/th relative h-10 select-none px-2 text-start align-middle font-medium text-muted-foreground', dragClass)} aria-sort={sort.key === c.key ? (sort.desc ? 'descending' : 'ascending') : undefined}>
                      <div className="flex min-w-0 items-center gap-0.5">
                        <button
                          type="button" onClick={() => sortBy(c.key)} onKeyDown={(e) => drag.onTitleKey(e, c.key)}
                          title={t('Sort by {label}. Drag to move, or press Alt and an arrow key.', { label: c.label })}
                          className={cn('flex min-w-0 flex-1 cursor-grab items-center gap-1 hover:text-foreground active:cursor-grabbing', marked(c.key) && 'text-foreground')}
                        >
                          <span className="truncate">{c.label}</span>
                          {marked(c.key) && (sort.desc ? <ArrowDown className="size-3.5 shrink-0" /> : <ArrowUp className="size-3.5 shrink-0" />)}
                        </button>
                        <ColumnFilterButton target={targets.get(c.key)!} filter={filters[c.key]} onChange={(filter) => setFilter(c.key, filter)} />
                      </div>
                      {resize.handle(c.key, c.label)}
                    </th>
                  )
                })}
                <th><span className="sr-only">{t('Actions')}</span></th>
                <th aria-hidden />
              </tr>
            </thead>
            </ContextMenuTrigger>
            <ColumnsContextMenu columns={columnItems} onReset={resetColumns} isDefault={columnsDefault} />
            </ContextMenu>
          </table>
        </div>
        <div ref={scroller} onScroll={titleScroll.follow} className="min-h-0 overflow-auto overscroll-x-none rounded-b-xl">
          <table className={cn('list-table table-fixed text-sm tabular-nums', compact && COMPACT_ROWS)} style={{ width: `max(100%, ${total}px)` }}>
            {colgroup}
            <tbody>
              {/* Space for the rows above and below those drawn, so the scrollbar is as for all of them. */}
              {rows.before > 0 && <tr aria-hidden style={{ height: rows.before }} />}
              {sorted.slice(rows.start, rows.end).map(result => (
                // Only its add button asks to add it; a click elsewhere ticks it, as on the torrent table.
                <tr
                  key={resultKey(result)}
                  // Shift ticks a range, where the browser would select the text in between.
                  onMouseDown={(e) => { if (e.shiftKey) e.preventDefault() }}
                  onClick={(e) => { if (result.fileUrl && !window.getSelection()?.toString()) toggle(resultKey(result), e.shiftKey) }}
                  className={cn('group text-muted-foreground', result.fileUrl && 'cursor-pointer', selected.has(resultKey(result)) ? 'list-row-tinted bg-primary/10 hover:bg-primary/15' : 'hover:bg-muted/50')}
                >
                  {/* Pinned while the other columns scroll sideways, as on the torrent table: a solid
                      background that mixes the row's tint into the card. */}
                  <td className={cn('sticky start-0 z-10 px-2 py-1.5', selected.has(resultKey(result))
                    ? 'bg-[color-mix(in_oklab,var(--primary)_10%,var(--card))] group-hover:bg-[color-mix(in_oklab,var(--primary)_15%,var(--card))]'
                    : 'bg-card group-hover:bg-[color-mix(in_oklab,var(--muted)_50%,var(--card))]')}>
                    {result.fileUrl && (
                      <Checkbox className="block" aria-label={t('Select {name}', { name: result.fileName })} checked={selected.has(resultKey(result))} onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggle(resultKey(result), e.shiftKey) }} />
                    )}
                  </td>
                  {visible.map(c => (
                    <td key={c.key} className={cn('truncate px-2 py-1.5 whitespace-nowrap', c.className)} title={c.key === 'fileName' ? result.fileName : undefined}>
                      {/* Numbers, sizes and dates read left to right, also in a right-to-left language. */}
                      {c.numeric ? <span dir="ltr">{c.cell(result)}</span>
                        : c.key === 'fileName' ? <span dir="auto" className="own-direction block truncate">{isAdded(result) && <AddedMark />}{c.cell(result)}</span>
                        : c.cell(result)}
                    </td>
                  ))}
                  <td className="px-1 py-0.5 text-foreground">{links(result, true)}</td>
                  <td aria-hidden />
                </tr>
              ))}
              {rows.after > 0 && <tr aria-hidden style={{ height: rows.after }} />}
            </tbody>
          </table>
        </div>
      </div>

      {/* Laid out like the torrent cards. */}
      {/* Scrolled on their own in the frame, with room for a card's focus ring. Placed, so hidden
          labels in the cards are placed in it, not in the page, which they'd make scroll. */}
      <div className={cn('relative mb-[var(--toolbar-room,0px)] frame:-m-1 frame:min-h-0 frame:overflow-y-auto frame:p-1 frame:pb-2 frame:[clip-path:inset(0_0_4px_0)]', showTable && 'hidden')}>
      <div className="max-sm:-mx-2">
      <ul data-list-edge className="card-grid">
        {(showTable ? [] : growing.shown).map(result => (
          <ResultCard
            key={resultKey(result)}
            result={result}
            size={shows('fileSize') && sizeText(result.fileSize)}
            source={shows('engineName') ? result.engineName : undefined}
            date={shows('pubDate') && published(result) > 0 ? published(result) : undefined}
            isSelected={selected.has(resultKey(result))}
            ticking={mouse || selected.size > 0}
            added={isAdded(result)}
            links={links(result)}
            onToggle={toggle}
          />
        ))}
      </ul>
      </div>
      {!showTable && growing.endMarker}
      </div>

    </div>
  )
}
