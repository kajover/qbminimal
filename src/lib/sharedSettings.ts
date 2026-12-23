import { loadFilterViews, parseFilterViews, type FilterView } from './filterViews'
import { onStored, readStored, writeStored } from './storage'
import { isPhone } from './platform'

// How the app looks and is arranged, kept in qBittorrent (5.2 and newer) as well as in this browser,
// so every browser opens the same way. Phones share theirs with phones, and computers and tablets
// with each other, as what fits one rarely fits the other.
// Left out: what belongs to one browser or moment (incognito mode, notifications, active filters,
// recent folders and searches, the sidebar's width), and ticks that delete files.
const VIEWS_KEY = 'qbminimal.filterViews'
const SHARED = [
  'theme', 'qbminimal.language', 'qbminimal.textSize', 'qbminimal.tabLabels', 'qbminimal.headerSpeeds', 'qbminimal.tabSpeeds', 'qbminimal.menuBar', 'qbminimal.colors',
  'qbminimal.torrentList', 'qbminimal.torrentColumns', VIEWS_KEY, 'qbminimal.actionBar', 'qbminimal.actionBar.phone',
  'qbminimal.sidebar', 'qbminimal.sidebarFolded', 'qbminimal.showEmptyStatuses',
  'qbminimal.searchView', 'qbminimal.searchWidths', 'qbminimal.searchHiddenColumns', 'qbminimal.searchColumnOrder',
  'qbminimal.searchSidebar', 'qbminimal.searchSidebarFolded', 'qbminimal.keepSearches', 'qbminimal.searchesShown',
  'qbminimal.logsAutoScroll', 'qbminimal.logsHidden',
]
const SWITCH_KEY = 'qbminimal.shareSettings'
// Changes qBittorrent hasn't got yet, kept so closing the page or losing the connection loses none.
const UNSENT_KEY = 'qbminimal.unsentSettings'
// Set once this browser has taken part.
const JOINED_KEY = 'qbminimal.sharesSettings'
// The saved views as qBittorrent last had them, to tell which ones changed here since.
const VIEWS_BASE_KEY = 'qbminimal.sharedViews'
// Several changes in a row, such as a column being dragged, go together.
const SEND_AFTER = 1000

export interface SettingsStore {
  loadClientData: (keys: string[]) => Promise<Record<string, unknown> | null>
  storeClientData: (data: Record<string, unknown>) => Promise<boolean>
}

export const sharingOn = () => readStored(SWITCH_KEY) !== 'off'
export const setSharing = (on: boolean) => {
  writeStored(SWITCH_KEY, on ? null : 'off')
  if (!on) writeStored(JOINED_KEY, null)
}

// Decided when the page opens: a phone that unfolds goes on as it started.
const kind = isPhone() ? 'phone' : 'desktop'
const storedAs = (key: string) => `qbminimal.${kind}.${key.replace(/^qbminimal\./, '')}`

const unsent = (): string[] => {
  try {
    const parsed: unknown = JSON.parse(readStored(UNSENT_KEY) ?? '[]')
    return Array.isArray(parsed) ? SHARED.filter(key => parsed.includes(key)) : []
  } catch {
    return []
  }
}
const saveUnsent = (keys: string[]) => writeStored(UNSENT_KEY, keys.length ? JSON.stringify(keys) : null)

// Set once qBittorrent has answered that it keeps such data.
let store: SettingsStore | null = null
let timer: ReturnType<typeof setTimeout> | undefined
// While qBittorrent's settings are being put in place, which isn't a change to send back.
let applying = false

// Saved views are one list, so another browser's would be lost if this one sent its own as it is: only
// what changed here goes on top of what qBittorrent has now.
async function mergeViews(from: SettingsStore): Promise<boolean> {
  const data = await from.loadClientData([storedAs(VIEWS_KEY)])
  if (!data) return false
  const shared = data[storedAs(VIEWS_KEY)]
  const theirs = parseFilterViews(typeof shared === 'string' ? shared : null)
  // With nothing there at all, qBittorrent lost them: none was deleted elsewhere.
  const base = parseFilterViews(shared === undefined ? null : readStored(VIEWS_BASE_KEY))
  // From here on that's what changes are told from, also when sending fails.
  writeStored(VIEWS_BASE_KEY, typeof shared === 'string' ? shared : null)
  // Changed only here: it goes as it is, in its own order.
  if (JSON.stringify(theirs) === JSON.stringify(base)) return true
  const mine = loadFilterViews()
  const named = (list: FilterView[], name: string) => list.find(view => view.name === name)
  const changed = mine.filter(view => JSON.stringify(view) !== JSON.stringify(named(base, view.name)))
  const kept = theirs.filter(view => named(mine, view.name) || !named(base, view.name)).map(view => named(changed, view.name) ?? view)
  const views = [...kept, ...changed.filter(view => !named(theirs, view.name))]
  applying = true
  writeStored(VIEWS_KEY, views.length ? JSON.stringify(views) : null)
  applying = false
  return true
}

export async function sendSettings(): Promise<void> {
  clearTimeout(timer)
  const keys = unsent()
  if (!store || !keys.length || !sharingOn()) return
  if (keys.includes(VIEWS_KEY) && !(await mergeViews(store))) return
  const sent = new Map(keys.map(key => [key, readStored(key)]))
  // false stands for the default, so a choice taken back is taken back everywhere.
  const ok = await store.storeClientData(Object.fromEntries([...sent].map(([key, value]) => [storedAs(key), value ?? false])))
  // One changed again meanwhile still has to go.
  if (ok && sent.has(VIEWS_KEY)) writeStored(VIEWS_BASE_KEY, sent.get(VIEWS_KEY) ?? null)
  if (ok) saveUnsent(unsent().filter(key => !sent.has(key) || sent.get(key) !== readStored(key)))
}

onStored((key) => {
  if (applying || !SHARED.includes(key) || !sharingOn()) return
  saveUnsent([...new Set([...unsent(), key])])
  clearTimeout(timer)
  timer = setTimeout(() => void sendSettings(), SEND_AFTER)
})
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void sendSettings() })

// Saved views are work, not a choice to pick again, so a browser joining adds its own to the shared
// ones. A name both have keeps the shared view.
function withOwnViews(shared: string | false): string | false {
  const views = parseFilterViews(shared || null)
  const own = loadFilterViews().filter(view => !views.some(other => other.name === view.name))
  return own.length ? JSON.stringify([...views, ...own]) : shared
}

// Puts qBittorrent's settings in this browser and says whether any changed. A setting qBittorrent
// doesn't have yet comes from here, so the first browser to open passes on its own.
export async function loadSharedSettings(from: SettingsStore, stillWanted = () => true): Promise<boolean> {
  if (!sharingOn()) return false
  const data = await from.loadClientData(SHARED.map(storedAs))
  if (!data) return false
  store = from
  // Too late: the pages already show this browser's own. The next visit takes them.
  if (!stillWanted()) return false
  const mine = new Set(unsent())
  const joining = readStored(JOINED_KEY) === null
  let changed = false
  applying = true
  for (const key of SHARED) {
    const value = data[storedAs(key)]
    const local = readStored(key)
    if (typeof value !== 'string' && value !== false) {
      if (local !== null) mine.add(key)
    } else if (!mine.has(key)) {
      if (key === VIEWS_KEY) writeStored(VIEWS_BASE_KEY, value || null)
      const next = joining && key === VIEWS_KEY ? withOwnViews(value) : value
      if (next !== value) mine.add(key)
      if ((next || null) !== local) {
        writeStored(key, next || null)
        changed = true
      }
    }
  }
  writeStored(JOINED_KEY, 'on')
  applying = false
  saveUnsent([...mine])
  void sendSettings()
  return changed
}
