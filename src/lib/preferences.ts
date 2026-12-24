import { t } from '@/i18n'
import { PREFERENCE_SECTIONS } from './preferenceSections'

export { PREFERENCE_SECTIONS }

// Every qBittorrent 5.2.3 preference the app can edit, plus the ones qBittorrent 5.3 adds, grouped
// like qBittorrent's own Options. Labels, choices, and units follow qBittorrent's preferences page.
// Settings page shows only the preferences the running qBittorrent reports, so each version
// sees just its own options.

export type PrefType = 'bool' | 'int' | 'number' | 'text' | 'textarea' | 'password' | 'path' | 'file' | 'select' | 'custom'

export type CustomPref = 'scanDirs' | 'webUiPassword' | 'apiKey' | 'networkInterface' | 'interfaceAddress' | 'testEmail' | 'trackerUrlList' | 'bannedPeers' | 'cookies' | 'shutdown'

export interface PrefOption {
  value: string | number
  label: string
  // The first libtorrent that has it.
  libtorrent?: readonly number[]
}

export interface PrefDef {
  key: string
  label: string
  type: PrefType
  options?: PrefOption[]
  unit?: string
  // The value qBittorrent stores is the shown value times this, such as KiB shown and bytes stored.
  scale?: number
  // The lowest and highest number it can be, as shown.
  min?: number
  max?: number
  // Whether qBittorrent takes the text.
  accepts?: (value: unknown) => boolean
  help?: string
  // An hour with its minute in another preference: shown as one time of day.
  minutes?: string
  minutesOf?: string
  // The time a time of day lasts until, shown in the same row; there, the key it belongs to.
  until?: PrefDef
  untilOf?: string
  // Greyed out unless this boolean preference is on.
  dependsOn?: string
  custom?: CustomPref
}

export interface PrefGroup {
  title: string
  warning?: string
  prefs: PrefDef[]
}

export interface PrefSection {
  id: string
  title: string
  groups: PrefGroup[]
}


// Converts a stored value to what the form shows.
export function toFormValue(def: PrefDef, value: unknown): unknown {
  if (def.type === 'bool') return !!value
  if (def.type === 'select' && def.options?.some(option => typeof option.value === 'string') && typeof value === 'boolean') return String(value)
  if ((def.type === 'int' || def.type === 'number') && typeof value === 'number' && def.scale) {
    return value > 0 ? Math.round((value / def.scale) * 100) / 100 : value
  }
  return value
}

// Converts a form value back to what qBittorrent stores. Returns undefined for an invalid number.
export function toStoredValue(def: PrefDef, value: unknown): unknown {
  if (def.type === 'int' || def.type === 'number') {
    const number = typeof value === 'number' ? value : Number(String(value).trim())
    if (String(value).trim() === '' || !Number.isFinite(number)) return undefined
    if (def.type === 'int' && !Number.isInteger(number) && !def.scale) return undefined
    return def.scale && number > 0 ? Math.round(number * def.scale) : number
  }
  if (def.type === 'select') {
    const option = def.options?.find(o => String(o.value) === String(value))
    if (!option) return value
    if (value === 'true' || value === 'false') return value === 'true'
    return option.value
  }
  return value
}

export const ALL_PREFS: PrefDef[] = PREFERENCE_SECTIONS.flatMap(section => section.groups.flatMap(group => group.prefs))

// qBittorrent takes 1 (the default save path) only for a folder new to it: one that saved elsewhere
// stays as it was, without a word. No path at all does what 1 should. Not for one that has 1
// already, as it would also end that folder's automatic management.
function watchTargets(before: unknown, now: unknown): unknown {
  const old = (before ?? {}) as Record<string, unknown>
  return Object.fromEntries(Object.entries((now ?? {}) as Record<string, unknown>)
    .map(([path, target]) => [path, target === 1 && Object.hasOwn(old, path) && old[path] !== 1 ? '' : target]))
}

// The stored values that differ from what qBittorrent sent, and a list of invalid labels. `edited` has
// only the settings changed by hand, as `changes` can bring along others that are sent with them.
export function getChangedPreferences(original: Record<string, unknown>, edits: Record<string, unknown>): { changes: Record<string, unknown>; invalid: string[]; edited: string[] } {
  const changes: Record<string, unknown> = {}
  const invalid: string[] = []
  const edited: string[] = []
  for (const [key, value] of Object.entries(edits)) {
    const def = ALL_PREFS.find(p => p.key === key)
    if (!def) {
      // Custom editors store their own final values.
      changes[key] = value
      edited.push(key)
      continue
    }
    // A password qBittorrent doesn't tell stays as it is when its box is cleared again.
    if (value === '' && !(key in original) && (def.type === 'password' || def.custom === 'webUiPassword')) continue
    const stored = def.type === 'custom' ? value : toStoredValue(def, value)
    const number = Number(value)
    // What qBittorrent has already can stay, whatever it is.
    const kept = JSON.stringify(stored) === JSON.stringify(original[key])
    // qBittorrent keeps whole numbers in 32 bits: of a larger one it makes another, often 0 = unlimited.
    const tooLarge = def.type === 'int' && Number(stored) >= 2 ** 31
    const outside = !kept && (tooLarge || (def.min !== undefined && number < def.min) || (def.max !== undefined && number > def.max))
    // A watched folder that saves to another one needs that one's path.
    const noFolder = def.custom === 'scanDirs' && Object.values(value ?? {}).some(target => typeof target === 'string' && !target.trim())
    if (stored === undefined || noFolder || outside || (!kept && def.accepts?.(value) === false)) {
      // With both ends of the range, it says which numbers it can be.
      invalid.push(def.min !== undefined && def.max !== undefined && !def.minutes && !def.minutesOf ? `${def.label} (${def.min}\u2013${def.max})` : def.label)
      edited.push(key)
      continue
    }
    if (!kept) {
      changes[key] = def.custom === 'scanDirs' ? watchTargets(original[key], stored) : stored
      edited.push(key)
    }
  }

  // qBittorrent only applies these when both halves arrive together.
  for (const pair of SENT_TOGETHER) {
    if (!pair.some(key => key in changes)) continue
    for (const key of pair) {
      if (key in changes) continue
      const def = ALL_PREFS.find(p => p.key === key)
      changes[key] = key in edits && def ? toStoredValue(def, edits[key]) : original[key]
    }
  }

  // A limit that's switched on needs a value of 0 or more, or qBittorrent turns it back off.
  for (const [enabledKey, valueKey, label] of LIMITS_WITH_SWITCH) {
    if (changes[enabledKey] === true || (enabledKey in changes === false && valueKey in changes && original[enabledKey] === true)) {
      const value = Number(changes[valueKey] ?? original[valueKey])
      if (!(value >= 0)) invalid.push(t(label))
    }
  }

  // Switched on without its files, HTTPS or another Web UI would leave no page to turn it off again.
  for (const [enabledKey, ...paths] of NEEDS_PATHS) {
    if (!(enabledKey in changes) && !paths.some(key => key in changes)) continue
    if (!(changes[enabledKey] ?? original[enabledKey])) continue
    for (const key of paths) {
      if (!String(changes[key] ?? original[key] ?? '').trim()) invalid.push(ALL_PREFS.find(p => p.key === key)!.label)
    }
  }
  // A time of day is one setting, whichever part of it changed.
  const settings = edited.map(key => ALL_PREFS.find(p => p.key === key)?.minutesOf ?? key)
  return { changes, invalid: [...new Set(invalid)], edited: [...new Set(settings)] }
}

const SENT_TOGETHER: string[][] = [
  ['schedule_from_hour', 'schedule_from_min'],
  ['schedule_to_hour', 'schedule_to_min'],
  ['max_ratio_enabled', 'max_ratio'],
  ['max_seeding_time_enabled', 'max_seeding_time'],
  ['max_inactive_seeding_time_enabled', 'max_inactive_seeding_time'],
]

const NEEDS_PATHS: string[][] = [
  ['use_https', 'web_ui_https_cert_path', 'web_ui_https_key_path'],
  ['alternative_webui_enabled', 'alternative_webui_path'],
]

const LIMITS_WITH_SWITCH: [string, string, string][] = [
  ['max_ratio_enabled', 'max_ratio', 'Ratio'],
  ['max_seeding_time_enabled', 'max_seeding_time', 'Seeding time'],
  ['max_inactive_seeding_time_enabled', 'max_inactive_seeding_time', 'Inactive time'],
]

// Whether the switch a setting belongs to is off, or one that switch belongs to in turn.
export function switchedOff(def: PrefDef, getValue: (key: string) => unknown): boolean {
  if (!def.dependsOn) return false
  if (!getValue(def.dependsOn)) return true
  const parent = ALL_PREFS.find(pref => pref.key === def.dependsOn)
  return !!parent && switchedOff(parent, getValue)
}

// Leaves out preferences this qBittorrent doesn't report, such as 5.3's options on 5.2, or ones
// a newer version removed. The app's own fields that aren't stored preferences stay, unless
// the switch they belong to is missing. So do passwords: Web API 2.17 takes them but no longer tells them.
export function getSupportedPrefs(prefs: PrefDef[], reported: Record<string, unknown>): PrefDef[] {
  return prefs.filter(def => def.key in reported || ((def.type === 'custom' || def.type === 'password') && (!def.dependsOn || def.dependsOn in reported)))
}
