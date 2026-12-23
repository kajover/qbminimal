import type { SearchJob } from './api'
import { readStored, writeStored } from './storage'

// qBittorrent before 5.3 doesn't say what each search was for, so this browser remembers it, with the plugin
// and category, so a search can be run again.
const PATTERNS_KEY = 'qbminimal.searchPatterns'

// `at` is when it was started, in ms; searches kept by older versions have none.
export interface SavedSearch { pattern: string; plugins: string; category: string; at?: number }

export function parseSavedSearches(raw: string | null): Record<string, SavedSearch> {
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : {}
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return Object.fromEntries(Object.entries(parsed).flatMap(([id, value]): [string, SavedSearch][] => {
      // Older versions kept only the text.
      if (typeof value === 'string') return [[id, { pattern: value, plugins: 'enabled', category: 'all' }]]
      const saved = value as Partial<SavedSearch> | null
      if (typeof saved?.pattern !== 'string') return []
      return [[id, {
        pattern: saved.pattern,
        plugins: typeof saved.plugins === 'string' ? saved.plugins : 'enabled',
        category: typeof saved.category === 'string' ? saved.category : 'all',
        ...(typeof saved.at === 'number' && { at: saved.at }),
      }]]
    }))
  } catch {
    return {}
  }
}

export const readSavedSearches = () => parseSavedSearches(readStored(PATTERNS_KEY))

// Without storage the list just shows search numbers.
export function rememberSearch(id: number, search: SavedSearch) {
  writeStored(PATTERNS_KEY, JSON.stringify({ ...readSavedSearches(), [id]: { ...search, at: Date.now() } }))
}

// What each search was for: from this browser's notes, else from qBittorrent 5.3, which also knows
// the ones started elsewhere.
export function searchTexts(jobs: readonly SearchJob[]): Record<string, SavedSearch> {
  const told = jobs.flatMap(({ id, pattern, category }): [string, SavedSearch][] => (pattern ? [[String(id), { pattern, plugins: 'enabled', category: category || 'all' }]] : []))
  return { ...Object.fromEntries(told), ...readSavedSearches() }
}

// The latest first. qBittorrent 5.3 lists searches in the order they were started; older versions in
// no order at all, so there the time noted here decides, and those without one come last.
export function latestFirst(jobs: readonly SearchJob[], saved: Record<string, SavedSearch>): SearchJob[] {
  const reversed = [...jobs].reverse()
  if (jobs.some(job => job.pattern !== undefined)) return reversed
  return reversed.sort((a, b) => (saved[b.id]?.at ?? 0) - (saved[a.id]?.at ?? 0))
}

export function forgetSearches(ids: number[]) {
  const saved = readSavedSearches()
  for (const id of ids) delete saved[id]
  writeStored(PATTERNS_KEY, Object.keys(saved).length ? JSON.stringify(saved) : null)
}

// Whether earlier searches stay in qBittorrent for reopening. Off by default, so each new search
// replaces the ones before it and they don't pile up.
const KEEP_KEY = 'qbminimal.keepSearches'
export const keepSearchesOn = () => readStored(KEEP_KEY) === 'on'
export const setKeepSearches = (on: boolean) => writeStored(KEEP_KEY, on ? 'on' : null)

// How many of the latest searches the sidebar lists before a "Show more" button.
const SHOWN_KEY = 'qbminimal.searchesShown'
export const DEFAULT_SEARCHES_SHOWN = 10
export function parseSearchesShown(raw: string | null): number {
  const value = Number(raw)
  return raw && Number.isInteger(value) && value >= 1 && value <= 500 ? value : DEFAULT_SEARCHES_SHOWN
}
export const searchesShown = () => parseSearchesShown(readStored(SHOWN_KEY))
export const setSearchesShown = (count: number) => writeStored(SHOWN_KEY, count === DEFAULT_SEARCHES_SHOWN ? null : String(count))
