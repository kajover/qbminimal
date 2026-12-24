import { ratioValue, percentOf } from './format'
import { CircleDot, ListOrdered, type LucideIcon } from 'lucide-react'
import { readStored, writeStored } from '@/lib/storage'
import { rankTexts } from '@/lib/collate'
import type { Torrent } from '@/types'
import { getTrackerHost, parseTags } from './torrentFilters'
import { getStateLabel, stateOrder } from './torrentState'
import type { FilterColumn, FilterKind } from './columnFilters'
import { t } from '@/i18n'

// The torrent table's columns. Each can be shown or hidden, dragged to a new place, and resized,
// and the layout is kept per device.
export const COLUMN_IDS = [
  'priority', 'name', 'size', 'progress', 'state_icon', 'state', 'num_seeds', 'num_leechs', 'dlspeed', 'upspeed', 'eta', 'ratio',
  'popularity', 'category', 'tags', 'added_on', 'completion_on', 'tracker', 'downloaded', 'uploaded', 'amount_left',
  'time_active', 'seeding_time', 'last_activity', 'availability', 'dl_limit', 'up_limit', 'ratio_limit', 'save_path',
  'total_size', 'completed', 'downloaded_session', 'uploaded_session', 'creation_date', 'seen_complete', 'reannounce',
  'download_path', 'private', 'infohash_v1', 'infohash_v2',
] as const
export type ColumnId = typeof COLUMN_IDS[number]

export interface ColumnDef {
  id: ColumnId
  // The name in menus, and in the header unless it has a shorter one.
  label: string
  header?: string
  // Pixels.
  width: number
  minWidth: number
  defaultVisible: boolean
  // Numbers line up on the right.
  numeric?: boolean
  // Shown in the header in place of the name.
  icon?: LucideIcon
  // Clicking the title sorts by it, unless another column already sorts the same.
  unsorted?: boolean
}

// The label is read when it's shown, so it follows a change of language.
const col = (id: ColumnId, label: () => string, width: number, defaultVisible: boolean, extra: Partial<ColumnDef> = {}): ColumnDef =>
  Object.defineProperty({ id, width, minWidth: 48, defaultVisible, ...extra }, 'label', { get: label, enumerable: true }) as ColumnDef

export const COLUMNS: ColumnDef[] = [
  // The queue position, as wide as the status icon's column.
  col('priority', () => t('Queue'), 40, true, { numeric: true, icon: ListOrdered, minWidth: 36 }),
  col('name', () => t('Name'), 320, true, { minWidth: 120 }),
  col('size', () => t('Size'), 90, true, { numeric: true }),
  // With the files left out too; Size counts only the ones chosen.
  col('total_size', () => t('Total size'), 90, false, { numeric: true }),
  col('progress', () => t('Progress'), 140, true, { minWidth: 80 }),
  // The state as an icon, named on hover. Status sorts and filters the same, so it does neither.
  col('state_icon', () => t('Status icon'), 40, true, { icon: CircleDot, minWidth: 36, unsorted: true }),
  col('state', () => t('Status'), 116, true, { minWidth: 80 }),
  col('num_seeds', () => t('Seeds'), 88, true, { numeric: true }),
  col('num_leechs', () => t('Peers'), 88, true, { numeric: true }),
  col('dlspeed', () => t('Down speed'), 110, true, { numeric: true }),
  col('upspeed', () => t('Up speed'), 110, true, { numeric: true }),
  col('eta', () => t('ETA'), 72, true, { numeric: true }),
  col('ratio', () => t('Ratio'), 72, true, { numeric: true }),
  col('popularity', () => t('Popularity'), 88, true, { numeric: true }),
  col('category', () => t('Category'), 130, true),
  col('tags', () => t('Tags'), 150, false),
  // Dates always show whole: "2026-11-06 19:11" with a margin for wider fonts, even when a narrower
  // width was saved.
  col('added_on', () => t('Added'), 132, true, { minWidth: 132 }),
  col('completion_on', () => t('Completed on'), 132, false, { minWidth: 132 }),
  // When the .torrent file was made.
  col('creation_date', () => t('Created on'), 132, false, { minWidth: 132 }),
  col('tracker', () => t('Tracker'), 150, false),
  col('private', () => t('Private'), 72, false),
  col('downloaded', () => t('Downloaded'), 100, false, { numeric: true }),
  col('uploaded', () => t('Uploaded'), 100, false, { numeric: true }),
  col('downloaded_session', () => t('Downloaded this session'), 100, false, { numeric: true }),
  col('uploaded_session', () => t('Uploaded this session'), 100, false, { numeric: true }),
  col('amount_left', () => t('Remaining'), 100, false, { numeric: true }),
  // How much of the chosen files is there, as qBittorrent's Completed column.
  col('completed', () => t('Completed'), 100, false, { numeric: true }),
  col('time_active', () => t('Time active'), 100, false, { numeric: true }),
  col('seeding_time', () => t('Seeding time'), 104, false, { numeric: true }),
  col('last_activity', () => t('Last activity'), 132, false, { minWidth: 132 }),
  // When a peer last had the whole torrent.
  col('seen_complete', () => t('Last seen complete'), 132, false, { minWidth: 132 }),
  col('reannounce', () => t('Next announce'), 100, false, { numeric: true }),
  col('availability', () => t('Availability'), 96, false, { numeric: true }),
  col('dl_limit', () => t('Down limit'), 100, false, { numeric: true }),
  col('up_limit', () => t('Up limit'), 100, false, { numeric: true }),
  col('ratio_limit', () => t('Ratio limit'), 96, false, { numeric: true }),
  col('save_path', () => t('Save path'), 200, false),
  col('download_path', () => t('Incomplete files'), 200, false),
  col('infohash_v1', () => t('Hash (v1)'), 200, false),
  col('infohash_v2', () => t('Hash (v2)'), 200, false),
]

const BY_ID = new Map(COLUMNS.map(def => [def.id, def]))
export const getColumn = (id: ColumnId): ColumnDef => BY_ID.get(id)!
const MAX_WIDTH = 1200

// Layouts saved before version 2 had the queue column hidden near the end; it now leads, as in qBittorrent.
const LAYOUT_VERSION = 2

export interface ColumnLayout {
  order: ColumnId[]
  hidden: ColumnId[]
  widths: Partial<Record<ColumnId, number>>
}

export const DEFAULT_COLUMN_LAYOUT: ColumnLayout = {
  order: [...COLUMN_IDS],
  hidden: COLUMNS.filter(def => !def.defaultVisible).map(def => def.id),
  widths: {},
}

// Whether a layout is the one Reset columns gives, so that choice can show there's nothing to undo.
export function isDefaultLayout(layout: ColumnLayout): boolean {
  const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every(id => b.includes(id))
  return layout.order.join() === DEFAULT_COLUMN_LAYOUT.order.join()
    && sameSet(layout.hidden, DEFAULT_COLUMN_LAYOUT.hidden)
    && Object.keys(layout.widths).length === 0
}

const isColumnId = (value: unknown): value is ColumnId => typeof value === 'string' && BY_ID.has(value as ColumnId)

// Keeps what it can from a saved layout. Columns added in a later version join next to the column
// they follow by default, with their default visibility, and the name column can't be hidden.
export function parseColumnLayout(raw: string | null): ColumnLayout {
  let saved: Partial<Record<keyof ColumnLayout | 'version', unknown>> = {}
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : {}
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) saved = parsed as typeof saved
  } catch {
    return DEFAULT_COLUMN_LAYOUT
  }
  const savedOrder = Array.isArray(saved.order) ? [...new Set(saved.order.filter(isColumnId))] : []
  const order = [...savedOrder]
  COLUMN_IDS.forEach((id, index) => {
    if (order.includes(id)) return
    const before = COLUMN_IDS.slice(0, index).reverse().find(other => order.includes(other))
    order.splice(before ? order.indexOf(before) + 1 : 0, 0, id)
  })
  let hidden = Array.isArray(saved.hidden)
    ? [...new Set(saved.hidden.filter(isColumnId))].filter(id => id !== 'name')
    : DEFAULT_COLUMN_LAYOUT.hidden
  if (savedOrder.length && saved.version !== LAYOUT_VERSION) {
    order.splice(order.indexOf('priority'), 1)
    order.unshift('priority')
    hidden = hidden.filter(id => id !== 'priority')
  }
  // Columns the saved layout didn't know about yet keep their default visibility.
  const newColumns = COLUMN_IDS.filter(id => !savedOrder.includes(id) && !getColumn(id).defaultVisible)
  const widths: Partial<Record<ColumnId, number>> = {}
  if (saved.widths && typeof saved.widths === 'object') {
    for (const [id, width] of Object.entries(saved.widths as Record<string, unknown>)) {
      if (isColumnId(id) && typeof width === 'number' && Number.isFinite(width)) widths[id] = clampWidth(id, width)
    }
  }
  return { order, hidden: savedOrder.length ? [...new Set([...hidden, ...newColumns])] : hidden, widths }
}

function clampWidth(id: ColumnId, width: number): number {
  return Math.round(Math.min(MAX_WIDTH, Math.max(getColumn(id).minWidth, width)))
}

export const columnWidth = (layout: ColumnLayout, id: ColumnId): number => layout.widths[id] ?? getColumn(id).width

export function visibleColumns(layout: ColumnLayout): ColumnDef[] {
  return layout.order.filter(id => !layout.hidden.includes(id)).map(getColumn)
}

export function toggleColumn(layout: ColumnLayout, id: ColumnId): ColumnLayout {
  if (id === 'name') return layout
  const hidden = layout.hidden.includes(id) ? layout.hidden.filter(other => other !== id) : [...layout.hidden, id]
  return { ...layout, hidden }
}

// Puts `id` where `target` is now, shifting the others along.
export function moveColumn(layout: ColumnLayout, id: ColumnId, target: ColumnId): ColumnLayout {
  if (id === target) return layout
  const order = layout.order.filter(other => other !== id)
  const from = layout.order.indexOf(id)
  const to = layout.order.indexOf(target)
  order.splice(to, 0, id)
  return from === -1 || to === -1 ? layout : { ...layout, order }
}

// The torrent table's columns as its Columns menu shows them; the name always shows.
export function torrentColumnChoices(layout: ColumnLayout, onChange: (layout: ColumnLayout) => void) {
  return {
    order: layout.order,
    shown: (id: ColumnId) => !layout.hidden.includes(id),
    locked: 'name' as ColumnId,
    label: (id: ColumnId) => getColumn(id).label,
    onToggle: (id: ColumnId) => onChange(toggleColumn(layout, id)),
    onMove: (id: ColumnId, target: ColumnId) => onChange(moveColumn(layout, id, target)),
  }
}

export function resizeColumn(layout: ColumnLayout, id: ColumnId, width: number): ColumnLayout {
  return { ...layout, widths: { ...layout.widths, [id]: clampWidth(id, width) } }
}

const STORAGE_KEY = 'qbminimal.torrentColumns'

export const loadColumnLayout = (): ColumnLayout => parseColumnLayout(readStored(STORAGE_KEY))
export const saveColumnLayout = (layout: ColumnLayout) => writeStored(STORAGE_KEY, isDefaultLayout(layout) ? null : JSON.stringify({ ...layout, version: LAYOUT_VERSION }))

// The tracker column shows hosts, like the tracker filter.
export const trackerHost = (url: string | undefined): string => (url ? getTrackerHost(url) : '')

// Effective ratio limit: max_ratio resolves global (-2) to qBittorrent's global limit (or -1 for
// unlimited). Falls back to ratio_limit when max_ratio isn't provided.
export function effectiveRatioLimit(torrent: Torrent): number | undefined {
  if (torrent.max_ratio !== undefined) return torrent.max_ratio
  return torrent.ratio_limit >= -1 ? torrent.ratio_limit : undefined
}

// The ratio limit as the table and the details show it: the limit in force, and whether it comes
// from the global setting (ratio_limit -2) rather than this torrent's own. Null when it's unknown.
export function ratioLimitShown(torrent: Torrent): { text: string; inherited: boolean } | null {
  const inherited = torrent.ratio_limit === -2
  const value = effectiveRatioLimit(torrent)
  // Old qBittorrent versions send only "global", not the limit it comes to.
  if (value === undefined) return inherited ? { text: t('Default'), inherited } : null
  return { text: value < 0 ? '∞' : value.toFixed(2), inherited }
}

// What each column sorts by. Text sorts alphabetically, everything else by number; statuses in
// qBittorrent's order.
function sortValue(torrent: Torrent, id: ColumnId): number | string {
  switch (id) {
    case 'name': return torrent.name
    case 'state': case 'state_icon': return stateOrder(torrent.state)
    case 'category': return torrent.category ?? ''
    case 'tags': return torrent.tags ?? ''
    case 'tracker': return trackerHost(torrent.tracker)
    case 'save_path': return torrent.save_path ?? ''
    case 'download_path': return torrent.download_path ?? ''
    case 'infohash_v1': return torrent.infohash_v1 ?? ''
    case 'infohash_v2': return torrent.infohash_v2 ?? ''
    case 'private': return torrent.private == null ? -1 : torrent.private ? 1 : 0
    case 'downloaded': return torrent.downloaded ?? torrent.total_downloaded ?? 0
    // Unknown queue positions and limits (-1 or 0) sort after real ones.
    case 'priority': return torrent.priority > 0 ? torrent.priority : Number.MAX_SAFE_INTEGER
    case 'dl_limit': case 'up_limit': return torrent[id] > 0 ? torrent[id] : Number.MAX_SAFE_INTEGER
    case 'ratio': return Math.min(ratioValue(torrent.ratio), Number.MAX_SAFE_INTEGER)
    // Infinite popularity (-1) sorts above every number, and none known below.
    case 'popularity': return torrent.popularity === undefined ? -2 : torrent.popularity < 0 ? Number.MAX_SAFE_INTEGER : torrent.popularity
    case 'ratio_limit': {
      const value = effectiveRatioLimit(torrent)
      return value === undefined ? -2 : value < 0 ? Number.MAX_SAFE_INTEGER : value
    }
    case 'eta': return torrent.eta >= 0 && torrent.eta < 8640000 ? torrent.eta : Number.MAX_SAFE_INTEGER
    default: {
      const value = torrent[id as keyof Torrent]
      return typeof value === 'number' ? value : 0
    }
  }
}

// The order of the texts last sorted, kept for the next refresh (rankTexts).
let nameRanks: ReadonlyMap<string, number> = new Map()
let valueRanks: ReadonlyMap<string, number> = new Map()

// The list in a column's order, equal values by name so rows don't trade places on each refresh.
// Each torrent's value is worked out once, not at every comparison: the list is sorted again with
// every refresh, and a tracker's host or a ratio limit isn't free.
export function sortTorrents(torrents: readonly Torrent[], id: ColumnId, direction: 'asc' | 'desc'): Torrent[] {
  const sign = direction === 'asc' ? 1 : -1
  const values = torrents.map(torrent => sortValue(torrent, id))
  nameRanks = rankTexts(torrents.map(torrent => torrent.name), nameRanks)
  const texts = values.filter(value => typeof value === 'string')
  valueRanks = rankTexts(texts, valueRanks)
  const keyed = torrents.map((torrent, i) => {
    const value = values[i]
    return { torrent, value: typeof value === 'string' ? valueRanks.get(value)! : value, name: nameRanks.get(torrent.name)! }
  })
  keyed.sort((a, b) => sign * (a.value - b.value || a.name - b.name))
  return keyed.map(entry => entry.torrent)
}

// How each column is filtered from its title (see lib/columnFilters).
const FILTER_KINDS: Record<ColumnId, FilterKind> = {
  priority: 'number', name: 'text', size: 'size', progress: 'percent', state_icon: 'set', state: 'set', num_seeds: 'number', num_leechs: 'number',
  dlspeed: 'speed', upspeed: 'speed', eta: 'duration', ratio: 'number', popularity: 'number', category: 'set', tags: 'set',
  added_on: 'date', completion_on: 'date', tracker: 'set', downloaded: 'size', uploaded: 'size', amount_left: 'size',
  time_active: 'duration', seeding_time: 'duration', last_activity: 'date', availability: 'number', dl_limit: 'speed',
  up_limit: 'speed', ratio_limit: 'number', save_path: 'text', total_size: 'size', completed: 'size', downloaded_session: 'size',
  uploaded_session: 'size', creation_date: 'date', seen_complete: 'date', reannounce: 'duration', download_path: 'text', private: 'set',
  infohash_v1: 'text', infohash_v2: 'text',
}

// The value a column's filter tests. Unknown values are NaN, which no range matches; unlimited and
// infinite ones are Infinity, which only a lower bound matches.
function filterValue(torrent: Torrent, id: ColumnId): number | string | string[] {
  const date = (seconds: number | undefined) => (seconds && seconds > 0 ? seconds : NaN)
  switch (id) {
    case 'priority': return torrent.priority > 0 ? torrent.priority : NaN
    case 'progress': return percentOf(torrent.progress)
    case 'state': case 'state_icon': return getStateLabel(torrent.state)
    case 'eta': return torrent.eta >= 0 && torrent.eta < 8640000 ? torrent.eta : Infinity
    case 'ratio': return ratioValue(torrent.ratio)
    case 'popularity': return torrent.popularity === undefined ? NaN : torrent.popularity < 0 ? Infinity : torrent.popularity
    case 'availability': return torrent.availability !== undefined && torrent.availability >= 0 ? torrent.availability : NaN
    case 'dl_limit': return torrent.dl_limit > 0 ? torrent.dl_limit : Infinity
    case 'up_limit': return torrent.up_limit > 0 ? torrent.up_limit : Infinity
    case 'ratio_limit': {
      const value = effectiveRatioLimit(torrent)
      return value === undefined ? NaN : value < 0 ? Infinity : value
    }
    case 'category': return torrent.category ?? ''
    case 'tags': return parseTags(torrent.tags)
    case 'added_on': return date(torrent.added_on)
    case 'completion_on': return date(torrent.completion_on)
    case 'last_activity': return date(torrent.last_activity)
    case 'creation_date': return date(torrent.creation_date)
    case 'seen_complete': return date(torrent.seen_complete)
    case 'downloaded_session': return torrent.downloaded_session ?? NaN
    case 'uploaded_session': return torrent.uploaded_session ?? NaN
    case 'reannounce': return torrent.reannounce ?? NaN
    // Words of no language: a saved filter must still match after the language changes.
    case 'private': return torrent.private == null ? '' : torrent.private ? 'yes' : 'no'
    default: return sortValue(torrent, id)
  }
}

// The status icon has no filter of its own: Status filters the same.
export const TORRENT_FILTER_COLUMNS: FilterColumn<Torrent>[] = COLUMNS.filter(def => def.id !== 'state_icon').map(def => ({
  id: def.id,
  get label() { return def.label },
  kind: FILTER_KINDS[def.id],
  value: (torrent: Torrent) => filterValue(torrent, def.id),
}))
