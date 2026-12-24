import { createElement, memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement, type ReactNode } from 'react'
import { textScale } from '@/lib/textSize'
import { useRowWindow } from '@/hooks/useRowWindow'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { Tooltip } from '@/components/ui/tooltip'
import { ContextMenu, ContextMenuTrigger } from '@/components/ui/context-menu'
import { ShortTime } from '@/components/ShortTime'
import { formatBytes, formatDuration, formatRatio, wholePercent } from '@/lib/format'
import { cn } from '@/lib/utils'
import { columnWidth, DEFAULT_COLUMN_LAYOUT, getColumn, isDefaultLayout, moveColumn, ratioLimitShown, resizeColumn, torrentColumnChoices, trackerHost, visibleColumns, type ColumnId, type ColumnLayout } from '@/lib/torrentColumns'
import { getStateIcon } from '@/lib/stateIcons'
import { DOWN_SPEED_COLOR, formatEta, getStatePill, getStateIconStyle, getStateLabel, stateLabels, UP_SPEED_COLOR, peerPair as pair } from '@/lib/torrentState'
import type { SortDirection } from '@/lib/listSettings'
import type { RowProps } from '@/hooks/useRowPress'
import { useRowHandlers, type RowHandlers } from '@/hooks/useRowHandlers'
import type { Torrent } from '@/types'
import { useTransferInfo } from '@/hooks/useApi'
import { ColumnsContextMenu } from '@/components/ColumnMenuItems'
import { ScheduledDeleteMark } from './ScheduledDeleteMark'
import { COMPACT_ROWS, fittedWidth, textWidth, useColumnDrag, useColumnResize, useTitleScroll, TableEdge } from '@/components/TableColumns'
import { ColumnFilterButton, SidebarFilterButton, type FilterTarget } from '@/components/ColumnFilters'
import type { ColumnFilter, ColumnFilters } from '@/lib/columnFilters'
import { modKey, withKeys } from '@/lib/shortcutKeys'
import { t } from '@/i18n'

// The tick box's cell stays in place over the row, so it draws its part of the row's focus outline itself,
// with the line below the row as its last pixel.
const PINNED_FOCUS = 'group-focus-visible:border-b-primary! group-focus-visible:[border-image:none]! group-focus-visible:shadow-[inset_2px_2px_0_var(--primary),inset_0_-1px_0_var(--primary)] rtl:group-focus-visible:shadow-[inset_-2px_2px_0_var(--primary),inset_0_-1px_0_var(--primary)]'

const SELECT_WIDTH = 40
// Where the browser can, the column titles follow the rows sideways through a scroll timeline,
// which moves them in the same frame as the rows. Otherwise they're scrolled to match on each
// scroll event, which can trail a frame behind.
const LINKED_SCROLL = typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('animation-timeline: --a') && CSS.supports('timeline-scope: --a')

// The checkbox stays in view while the other columns scroll sideways. Its background has to be
// solid, so it mixes the row's hover tint into the card color. Neither fades: the highlight follows
// the pointer at once, on the whole row together.
// Columns of words, which follow the language's direction; all others are numbers or paths.
const WORD_COLUMNS: ReadonlySet<ColumnId> = new Set(['name', 'state', 'state_icon', 'category', 'tags'])

// The two columns headed by an icon, centered under it.
const CENTERED_COLUMNS: ReadonlySet<ColumnId> = new Set(['priority', 'state_icon'])

const PINNED_LEFT = 'sticky start-0 z-10 bg-card group-hover:bg-[color-mix(in_oklab,var(--muted)_50%,var(--card))]'
const PINNED_SELECTED = 'bg-muted group-hover:bg-muted'

// A dash in place of a speed of zero, so the moving torrents stand out.
const speed = (bytes: number, color: string) => (bytes > 0 ? <span className={color}>{formatBytes(bytes)}/s</span> : <span className="text-muted-foreground/60">-</span>)
const limit = (bytes: number) => (bytes > 0 ? `${formatBytes(bytes)}/s` : '∞')

function Cell({ torrent, id }: { torrent: Torrent; id: ColumnId }): ReactNode {
  switch (id) {
    // One span: compact rows centre an svg that sits straight in a cell, as for the status icon.
    case 'name': return <span dir="auto" className="own-direction block truncate text-foreground" title={torrent.name}><ScheduledDeleteMark torrent={torrent} />{torrent.name}</span>
    case 'size': return formatBytes(torrent.size)
    case 'progress': {
      // Whole percents, rounded down so only a finished torrent reads 100%.
      const percent = wholePercent(torrent.progress)
      return (
        <div className="flex items-center gap-2">
          <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-secondary">
            <div className="h-full bg-primary" style={{ width: `${torrent.progress * 100}%` }} />
          </div>
          <span className="w-9 shrink-0 text-xs text-muted-foreground">{percent}%</span>
        </div>
      )
    }
    case 'state':
      return (
        // Inline, so its text sits on the same line as the text in the other columns; the cell cuts
        // off a label too long for it.
        <span data-pill className={getStatePill(torrent.state, torrent.completion_on)} title={torrent.error || undefined}>
          {getStateLabel(torrent.state, torrent.completion_on)}
        </span>
      )
    case 'state_icon': {
      const label = getStateLabel(torrent.state, torrent.completion_on)
      return createElement(getStateIcon(torrent.state, torrent.completion_on), { role: 'img', 'aria-label': label, className: cn('inline size-4 align-text-bottom', getStateIconStyle(torrent.state, torrent.completion_on)) }, <title>{label}</title>)
    }
    case 'num_seeds': return pair(torrent.num_seeds, torrent.num_complete)
    case 'num_leechs': return pair(torrent.num_leechs, torrent.num_incomplete)
    case 'dlspeed': return speed(torrent.dlspeed, DOWN_SPEED_COLOR)
    case 'upspeed': return speed(torrent.upspeed, UP_SPEED_COLOR)
    case 'eta': return formatEta(torrent.eta)
    case 'ratio': return formatRatio(torrent.ratio)
    case 'category': return <span title={torrent.category}>{torrent.category}</span>
    case 'tags': return <span title={torrent.tags}>{torrent.tags}</span>
    case 'added_on': return <ShortTime seconds={torrent.added_on} />
    case 'completion_on': return <ShortTime seconds={torrent.completion_on} />
    case 'tracker': return <span title={torrent.tracker}>{trackerHost(torrent.tracker)}</span>
    case 'downloaded': return formatBytes(torrent.downloaded ?? torrent.total_downloaded ?? 0)
    case 'uploaded': return formatBytes(torrent.uploaded ?? 0)
    case 'amount_left': return formatBytes(torrent.amount_left ?? 0)
    case 'time_active': return formatDuration(torrent.time_active)
    case 'seeding_time': return formatDuration(torrent.seeding_time)
    case 'last_activity': return <ShortTime seconds={torrent.last_activity} />
    case 'availability': return torrent.availability !== undefined && torrent.availability >= 0 ? torrent.availability.toFixed(2) : '-'
    // qBittorrent's * for a torrent outside the queue.
    case 'priority': return torrent.priority > 0 ? torrent.priority : <span className="text-muted-foreground/60">*</span>
    case 'popularity': return torrent.popularity === undefined ? '-' : torrent.popularity < 0 ? '∞' : torrent.popularity.toFixed(2)
    case 'dl_limit': return limit(torrent.dl_limit)
    case 'up_limit': return limit(torrent.up_limit)
    case 'ratio_limit': {
      // A limit from the global setting is muted like the other facts, so a torrent's own limit stands out.
      const shown = ratioLimitShown(torrent)
      if (!shown) return '-'
      return shown.inherited ? <span title={t('Default')}>{shown.text}</span> : <span className="text-foreground">{shown.text}</span>
    }
    case 'save_path': return <span title={torrent.save_path}>{torrent.save_path}</span>
    case 'total_size': return formatBytes(torrent.total_size)
    case 'completed': return formatBytes(torrent.completed ?? 0)
    // Older qBittorrent versions don't report these: a dash, not a made-up zero.
    case 'downloaded_session': return torrent.downloaded_session === undefined ? '-' : formatBytes(torrent.downloaded_session)
    case 'uploaded_session': return torrent.uploaded_session === undefined ? '-' : formatBytes(torrent.uploaded_session)
    case 'creation_date': return <ShortTime seconds={torrent.creation_date} />
    case 'seen_complete': return <ShortTime seconds={torrent.seen_complete} />
    case 'reannounce': return torrent.reannounce === undefined ? '-' : formatDuration(torrent.reannounce)
    case 'private': return torrent.private == null ? '-' : torrent.private ? t('Yes') : t('No')
    case 'download_path': return torrent.download_path ? <span title={torrent.download_path}>{torrent.download_path}</span> : '-'
    case 'infohash_v1': return torrent.infohash_v1 ? <span className="font-mono" title={torrent.infohash_v1}>{torrent.infohash_v1}</span> : '-'
    case 'infohash_v2': return torrent.infohash_v2 ? <span className="font-mono" title={torrent.infohash_v2}>{torrent.infohash_v2}</span> : '-'
  }
}

// One row. It draws again only when its own torrent, selection, open state, focus or the columns
// change. When every row was drawn again for each one scrolled past, a fast scroll showed an empty
// table until it stopped.
const TorrentRow = memo(function TorrentRow({ torrent, columnIds, isSelected, isOpen, tabIndex, handlers }: {
  torrent: Torrent
  // The ids joined by commas: text, so it only counts as changed when the columns do.
  columnIds: string
  isSelected: boolean
  isOpen: boolean
  tabIndex: number | undefined
  handlers: RowHandlers
}) {
  const { onToggle, ...events } = handlers
  return (
    <tr
      {...events}
      data-hash={torrent.hash}
      tabIndex={tabIndex}
      aria-selected={isSelected}
      aria-current={isOpen ? 'true' : undefined}
      className={cn(
        'group cursor-pointer text-muted-foreground outline-hidden select-none hover:bg-muted/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-primary [-webkit-touch-callout:none]',
        isSelected && 'bg-muted hover:bg-muted',
        isOpen && 'list-row-tinted bg-primary/10 hover:bg-primary/15 shadow-[inset_3px_0_0_var(--open-line)] rtl:shadow-[inset_-3px_0_0_var(--open-line)]',
      )}
    >
      {/* The whole cell toggles the tick box, without opening the details. */}
      <td data-row-select onClick={(e) => { if (!(e.target as HTMLElement).closest('[role="checkbox"]')) onToggle(e.shiftKey) }} className={cn('cursor-pointer px-2 py-1.5', PINNED_LEFT, PINNED_FOCUS, isSelected && PINNED_SELECTED, isOpen && 'bg-[color-mix(in_oklab,var(--primary)_10%,var(--card))] group-hover:bg-[color-mix(in_oklab,var(--primary)_15%,var(--card))]', isOpen && 'shadow-[inset_3px_0_0_var(--open-line)] rtl:shadow-[inset_-3px_0_0_var(--open-line)]')}>
        <Checkbox
          className="block"
          // As its row: Tab would stop at the box of every other row, too. Space ticks the row with the focus.
          tabIndex={tabIndex}
          aria-label={t('Select {name}', { name: torrent.name })}
          checked={isSelected}
          // Handled here rather than on change, to see whether Shift is down.
          onClick={(e) => { e.preventDefault(); onToggle(e.shiftKey) }}
        />
      </td>
      {columnIds.split(',').map(id => (
        <td key={id} className={cn('truncate px-2 py-1.5 whitespace-nowrap', CENTERED_COLUMNS.has(id as ColumnId) && 'text-center')}>
          {/* Numbers, sizes, dates and paths read left to right, also in a right-to-left language. */}
          {WORD_COLUMNS.has(id as ColumnId) ? <Cell torrent={torrent} id={id as ColumnId} /> : <span dir="ltr"><Cell torrent={torrent} id={id as ColumnId} /></span>}
        </td>
      ))}
      <td aria-hidden />
    </tr>
  )
})

interface TorrentTableProps {
  torrents: Torrent[]
  layout: ColumnLayout
  onLayoutChange: (layout: ColumnLayout) => void
  // Reset columns also puts the sort order back.
  onResetSort: () => void
  selected: ReadonlySet<string>
  // Whether every, some, or none of the matching torrents are selected, for the header checkbox.
  selectAllState: boolean | 'indeterminate'
  // A checkbox click. With Shift it selects the range from the last row clicked.
  onToggle: (hash: string, range: boolean) => void
  onSelectAll: (checked: boolean) => void
  // The torrent shown in the details panel, marked in the list.
  openHash: string | null
  sortField: ColumnId
  sortDirection: SortDirection
  // Whether the sort is marked in the titles: not in the default order before one is picked.
  sortShown: boolean
  onSort: (field: ColumnId) => void
  // Click, long-press, and right-click handlers for a row.
  rowProps: (torrent: Torrent) => RowProps
  // Wraps the table body, for the right-click menu.
  wrapBody: (body: ReactElement) => ReactNode
  // The filters set from the column titles, and what each column's filter needs.
  columnFilters: ColumnFilters
  filterTargets: ReadonlyMap<string, FilterTarget>
  // Columns the sidebar filters: their titles offer the sidebar's own tick boxes.
  sidebarFilter?: { has: (columnId: string) => boolean; active: (columnId: string) => boolean; choices: (columnId: string) => ReactNode }
  onColumnFilter: (id: ColumnId, filter: ColumnFilter | null) => void
  /** Shown below the rows (the pages, outside the frame). */
  footer?: ReactNode
  // The compact view: the same table with low rows.
  compact?: boolean
}

// A table whose columns can be dragged to a new place, resized from their right edge, sorted by
// clicking, and shown or hidden from the Columns menu. Alt + arrow keys on a header move it too.
// Clicking a row selects it and opens its details; Ctrl or Cmd adds to the selection, Shift a range.
export function TorrentTable({ torrents, layout, onLayoutChange, onResetSort, selected, selectAllState, onToggle, onSelectAll, openHash, sortField, sortDirection, sortShown, onSort, rowProps, wrapBody, columnFilters, filterTargets, onColumnFilter, sidebarFilter, footer, compact }: TorrentTableProps) {
  const { data: serverState } = useTransferInfo()
  // qBittorrent hides its # column while queueing is off, when every torrent would show *.
  const defaultSort = !sortShown
  const columns = visibleColumns(layout).filter(def => def.id !== 'priority' || serverState?.queueing !== false)
  const scroller = useRef<HTMLDivElement>(null)
  const head = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLDivElement>(null)

  // Widths are saved as they were for 12px text, so the table's 14px text and a larger text size
  // widen them to keep their text fitting.
  const scale = textScale() * (14 / 12)
  // No column is narrower than its title needs, with room for the sort arrow and the filter button,
  // in any language and text size.
  const columnKey = columns.map(def => def.id).join()
  const queueDigits = String(torrents.reduce((most, torrent) => Math.max(most, torrent.priority), 0)).length
  const titleWidths = useMemo(() => Object.fromEntries(columns.map(def =>
    // The title's own width, plus its padding (16px), the arrow (14px and its gap), the filter button (20px and its gap), and a margin.
    // A column that neither sorts nor filters needs no room for those, nor does the queue, whose
    // arrow sits in the free space beside its icon.
    [def.id, Math.max(
      Math.ceil((def.icon ? 16 : textWidth(def.header ?? def.label, 12 * scale)) + 16 + (def.unsorted || def.id === 'priority' ? 0 : 18 + 22) + 4),
      // The status column also fits its longest label in this language: 12px text, the badge's
      // padding (12px), the cell's (16px), and a margin.
      def.id === 'state' ? Math.ceil(Math.max(...stateLabels().map(label => textWidth(label, 12 * textScale()))) + 12 + 16 + 4)
        // A long queue's positions show whole.
        : def.id === 'priority' ? Math.ceil(textWidth('0'.repeat(queueDigits), 12 * scale)) + 16 + 2 : 0,
    )])) as Partial<Record<ColumnId, number>>,
  // oxlint-disable-next-line react/exhaustive-deps -- the ids stand for the columns
  [columnKey, scale, queueDigits])
  const minWidthOf = (id: ColumnId) => Math.max(getColumn(id).minWidth * scale, titleWidths[id] ?? 0)
  const resize = useColumnResize<ColumnId>({
    widthOf: id => Math.max(columnWidth(layout, id) * scale, minWidthOf(id)),
    minWidthOf,
    onResize: (id, width) => onLayoutChange(resizeColumn(layout, id, width / scale)),
    // Double-clicking the edge fits the column to its widest value on this page, and to its title.
    // The first cell of each row is the checkbox.
    onFit: id => {
      const width = fittedWidth(frame.current, columns.findIndex(def => def.id === id) + 1)
      if (width) onLayoutChange(resizeColumn(layout, id, width / scale))
    },
  })
  const widthOf = resize.width
  const drag = useColumnDrag<ColumnId>({ keys: columns.map(def => def.id), onMove: (id, target) => onLayoutChange(moveColumn(layout, id, target)), busy: resize.busy })
  const total = SELECT_WIDTH * scale + columns.reduce((sum, def) => sum + widthOf(def.id), 0)

  // The titles are a table of their own, kept in view below the header while the rows scroll
  // under them (a sticky row can't be inside the rows' sideways scroller), and scrolled sideways
  // along with the rows.
  const titleScroll = useTitleScroll(head, scroller)
  const rows = useRowWindow(scroller, torrents.length)
  const handlersFor = useRowHandlers(torrents, rowProps, onToggle)
  const drawn = torrents.slice(rows.start, rows.end)
  const tabStops = drawn.map(torrent => rowProps(torrent).tabIndex)
  // The row Tab reaches may be scrolled out of those drawn: then it reaches one in view, or none would be left.
  if (rows.visible !== undefined && !tabStops.includes(0)) tabStops[rows.visible - rows.start] = 0
  // How far the rows can scroll sideways, which is how far the titles move along the timeline.
  const [scrollRange, setScrollRange] = useState(0)
  // Only once the rows are known to scroll: Chrome's page crashed when the timeline came with a new
  // table while some text was selected.
  const linked = LINKED_SCROLL && scrollRange > 0
  // Text selected on the page before stays selected across the new one, and pressing a title just
  // after the table opened then crashed Chrome's page too, so it's let go. Not while typing: the
  // table also comes back when a search finds something again, and the field would lose its cursor.
  useLayoutEffect(() => {
    if (LINKED_SCROLL && !document.activeElement?.matches('input, textarea')) getSelection()?.removeAllRanges()
  }, [])
  useEffect(() => {
    const body = scroller.current
    if (!LINKED_SCROLL || !body) return
    const observer = new ResizeObserver(() => setScrollRange(body.scrollWidth - body.clientWidth))
    observer.observe(body)
    if (body.firstElementChild) observer.observe(body.firstElementChild)
    return () => observer.disconnect()
  }, [])
  // The titles can't be scrolled themselves, so a sideways wheel or trackpad over them moves the rows.
  const wheelOnHead = (deltaX: number) => {
    if (deltaX && scroller.current) scroller.current.scrollLeft += deltaX
  }
  const tableWidth = { width: `max(100%, ${total}px)` }
  const colgroup = (
    <colgroup>
      <col style={{ width: SELECT_WIDTH * scale }} />
      {columns.map(def => <col key={def.id} style={{ width: widthOf(def.id) }} />)}
      {/* Takes any room left over, so the columns keep their widths. */}
      <col />
    </colgroup>
  )

  return (
    // Outside the frame it reaches as far down as the selection bar, which then covers its pages
    // bar; it sits into the page's bottom padding, so the page itself doesn't scroll.
    <div ref={frame} data-list-edge className="relative flex min-h-0 flex-col rounded-xl border border-transparent bg-card max-sm:-mx-2 window-scroll:-mb-[calc(1rem-var(--selection-bar-gap,0.25rem))] window-scroll:max-h-[calc(100dvh-var(--header-height,calc(3rem+1px+env(safe-area-inset-top)))-var(--bottom-nav-height,0px)-var(--selection-bar-gap,0.25rem)-1rem)]" style={LINKED_SCROLL ? { timelineScope: '--table-x', '--table-scroll': `${scrollRange}px` } as CSSProperties : undefined}>
        <TableEdge />
      <div
        ref={head}
        onScroll={titleScroll.onScroll}
        onFocus={titleScroll.onFocus}
        // Only the titles' own wheel: the right-click menu's bubbles here through React too.
        onWheel={(e) => { if (e.currentTarget.contains(e.target as Node)) wheelOnHead(e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) }}
        className="shrink-0 overflow-hidden rounded-t-xl border-b bg-card"
      >
      <table className={cn('table-fixed text-sm tabular-nums', linked && 'table-head-linked')} style={tableWidth}>
        {colgroup}
        <ContextMenu>
        <ContextMenuTrigger asChild>
        <thead>
          <tr>
            <th className={cn('sticky start-0 z-10 h-10 bg-card px-2 text-start', linked && 'table-head-pinned')}>
              {/* With some selected (a dash), a click clears them; the next one selects all. Its label says which. */}
              {/* Wrapped, as the tooltip would put its own data-state on the box and hide the dash. */}
              <Tooltip label={selectAllState === false ? withKeys(t('Select all'), modKey('A')) : withKeys(t('Clear selection'), 'Esc')}>
                <span className="flex w-fit">
                  <Checkbox aria-label={selectAllState === false ? t('Select all') : t('Clear selection')} checked={selectAllState} onCheckedChange={(checked) => onSelectAll(selectAllState !== 'indeterminate' && checked === true)} />
                </span>
              </Tooltip>
            </th>
            {columns.map(def => {
              // The default order, newest first, isn't marked until a sort is picked.
              const sorted = sortField === def.id && !defaultSort
              const { className: dragClass, ...dragProps } = drag.titleProps(def.id)
              // The queue has no filter button of its own; the sidebar's funnel still offers it.
              const target = def.id === 'priority' ? undefined : filterTargets.get(def.id)
              const filterButton = target ? <ColumnFilterButton target={target} filter={columnFilters[def.id]} onChange={(filter) => onColumnFilter(def.id, filter)} />
                : sidebarFilter?.has(def.id) && <SidebarFilterButton label={t('Filter {label}', { label: def.label })} active={sidebarFilter.active(def.id)}>{sidebarFilter.choices(def.id)}</SidebarFilterButton>
              return (
                <th
                  key={def.id}
                  {...dragProps}
                  aria-sort={sortField === def.id ? (sortDirection === 'asc' ? 'ascending' : 'descending') : undefined}
                  className={cn(
                    'group/th relative h-10 select-none px-2 text-start align-middle font-medium text-muted-foreground',
                    dragClass,
                  )}
                >
                  <div className="flex min-w-0 items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => { if (!def.unsorted) onSort(def.id) }}
                      onKeyDown={(e) => drag.onTitleKey(e, def.id)}
                      title={def.unsorted ? t('{label}. Drag to move, or press Alt and an arrow key.', { label: def.label }) : t('Sort by {label}. Drag to move, or press Alt and an arrow key.', { label: def.label })}
                      aria-label={def.header || def.icon ? def.label : undefined}
                      className={cn('flex min-w-0 flex-1 cursor-grab items-center gap-1 hover:text-foreground active:cursor-grabbing', sorted && 'text-foreground', CENTERED_COLUMNS.has(def.id) && 'relative justify-center')}
                    >
                      {def.icon ? <def.icon aria-hidden className="size-4 shrink-0" /> : <span className="truncate">{def.header ?? def.label}</span>}
                      {/* Beside a centered icon it takes no room, so the icon stays in the middle. */}
                      {sorted && createElement(sortDirection === 'asc' ? ArrowUp : ArrowDown, { className: CENTERED_COLUMNS.has(def.id) ? 'absolute start-[calc(50%+9px)] size-3' : 'size-3.5 shrink-0' })}
                    </button>
                    {filterButton}
                  </div>
                  {resize.handle(def.id, def.label)}
                </th>
              )
            })}
            <th aria-hidden />
          </tr>
        </thead>
        </ContextMenuTrigger>
        <ColumnsContextMenu columns={torrentColumnChoices(layout, onLayoutChange)} isDefault={isDefaultLayout(layout) && defaultSort} onReset={() => { onLayoutChange(DEFAULT_COLUMN_LAYOUT); onResetSort() }} />
        </ContextMenu>
      </table>
      </div>
      {/* Rows scroll here, both ways; the titles above follow sideways. */}
      <div ref={scroller} data-row-scroller onScroll={LINKED_SCROLL ? undefined : titleScroll.follow} style={linked ? { scrollTimeline: '--table-x inline' } as CSSProperties : undefined} className="min-h-0 overflow-auto overscroll-x-none rounded-b-xl">
      {/* Compact: the rows lose most of their padding (about 25px instead of 37px, as qui's dense
          rows), so more fit in the same height. */}
      {/* A grid, whose rows can be selected: screen readers say so only there. */}
      <table role="grid" aria-label={t('Torrents')} aria-multiselectable className={cn('list-table table-fixed caption-bottom text-sm tabular-nums', compact && COMPACT_ROWS)} style={tableWidth}>
        {colgroup}
        {wrapBody(
          <tbody>
            {/* Space for the rows above and below those drawn, so the scrollbar is as for all of them. */}
            {rows.before > 0 && <tr aria-hidden style={{ height: rows.before }} />}
            {drawn.map((torrent, i) => (
              <TorrentRow
                key={torrent.hash}
                torrent={torrent}
                columnIds={columnKey}
                isSelected={selected.has(torrent.hash)}
                isOpen={openHash === torrent.hash}
                tabIndex={tabStops[i]}
                handlers={handlersFor(torrent.hash)}
              />
            ))}
            {rows.after > 0 && <tr aria-hidden style={{ height: rows.after }} />}
          </tbody>,
        )}
      </table>
      </div>
      {/* Below the rows, so it stays in view while they scroll. */}
      {footer && <div className="shrink-0 border-t">{footer}</div>}
    </div>
  )
}
