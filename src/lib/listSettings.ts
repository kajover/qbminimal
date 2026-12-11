import { COLUMN_IDS, type ColumnId } from './torrentColumns'
import { t } from '@/i18n'

// The torrent list's sort and view, kept per device so the list opens the way it was left.
// Its filters aren't kept: each visit starts with every torrent showing, so none can hide unnoticed.
export type SortField = ColumnId
export type SortDirection = 'asc' | 'desc'
// 'auto' shows the table on wide screens and cards on phones.
export type ListView = 'auto' | 'table' | 'compact' | 'cards'
// The view on screen. Compact is the table with low rows, so more fit in the same height.
export type ShownView = Exclude<ListView, 'auto'>
// The view button goes through them in turn.
export const NEXT_VIEW: Record<ShownView, ShownView> = { table: 'compact', compact: 'cards', cards: 'table' }
export const viewLabel = (view: ShownView) => (view === 'table' ? t('Table view') : view === 'compact' ? t('Compact view') : t('Card view'))
export const isShownView = (value: unknown): value is ShownView => value === 'table' || value === 'compact' || value === 'cards'

export interface ListSettings {
  sortField: SortField
  sortDirection: SortDirection
  view: ListView
}

// Newest first, by when each torrent was added, as qui sorts its table until you choose otherwise.
export const DEFAULT_LIST_SETTINGS: ListSettings = { sortField: 'added_on', sortDirection: 'desc', view: 'auto' }

const STORAGE_KEY = 'qbminimal.torrentList'
// Settings saved before version 2 kept the old default sort by name, so that one is left behind.
// Versions 2 and 3 saved the old default, the queue order, even unchosen: that one moves on too.
const SETTINGS_VERSION = 4

// Anything unreadable or out of date falls back to the defaults, one value at a time.
export function parseListSettings(raw: string | null): ListSettings {
  let saved: Record<string, unknown> = {}
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : {}
    if (parsed && typeof parsed === 'object') saved = parsed as Record<string, unknown>
  } catch {
    return DEFAULT_LIST_SETTINGS
  }
  const oldDefault = saved.version !== SETTINGS_VERSION && saved.sortField === 'priority' && saved.sortDirection !== 'desc'
  const kept = (saved.version === SETTINGS_VERSION || saved.version === 2 || saved.version === 3) && !oldDefault && COLUMN_IDS.includes(saved.sortField as SortField)
  return {
    sortField: kept ? saved.sortField as SortField : DEFAULT_LIST_SETTINGS.sortField,
    sortDirection: kept ? (saved.sortDirection === 'desc' ? 'desc' : 'asc') : DEFAULT_LIST_SETTINGS.sortDirection,
    view: isShownView(saved.view) ? saved.view : 'auto',
  }
}

export function loadListSettings(): ListSettings {
  try {
    return parseListSettings(localStorage.getItem(STORAGE_KEY))
  } catch {
    return DEFAULT_LIST_SETTINGS
  }
}

export function saveListSettings(settings: ListSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...settings, version: SETTINGS_VERSION }))
  } catch {
    // Private browsing can block storage. The list still works, it just won't be remembered.
  }
}
