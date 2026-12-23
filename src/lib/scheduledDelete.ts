import { typedNumber } from './columnFilters'
import type { Torrent } from '@/types'
import { ratioValue } from '@/lib/format'
import { readStored, writeStored } from '@/lib/storage'
import { NO_LIMIT, parseShareLimits, type ShareLimits } from '@/lib/shareLimits'

// Delete later is a torrent's own seeding limits with a Remove action: qBittorrent deletes it
// once the first limit is reached, with no page open. A torrent whose own limits end in Remove
// counts as scheduled, however they were set.
const REMOVE_ACTIONS = new Set(['Remove', 'RemoveWithContent'])

type LimitFields = Pick<Torrent, 'ratio_limit' | 'seeding_time_limit' | 'inactive_seeding_time_limit' | 'share_limit_action' | 'share_limits_mode'>

export interface DeleteSchedule {
  // Minutes of seeding, or null for none.
  seedingMinutes: number | null
  ratio: number | null
  withFiles: boolean
}

export const canScheduleDelete = (torrents: readonly Pick<Torrent, 'share_limit_action'>[]) =>
  torrents.length > 0 && torrents.every(torrent => torrent.share_limit_action !== undefined)

export function scheduleOf(torrent: LimitFields): DeleteSchedule | null {
  if (!torrent.share_limit_action || !REMOVE_ACTIONS.has(torrent.share_limit_action)) return null
  const seedingMinutes = torrent.seeding_time_limit >= 0 ? torrent.seeding_time_limit : null
  const ratio = torrent.ratio_limit >= 0 ? torrent.ratio_limit : null
  // Remove with only the global limits behind it isn't something this dialog set.
  if (seedingMinutes === null && ratio === null) return null
  return { seedingMinutes, ratio, withFiles: torrent.share_limit_action === 'RemoveWithContent' }
}

// Any limit qBittorrent may reach ends it, as the dialog says.
export function scheduleLimits(schedule: DeleteSchedule, torrent: Pick<Torrent, 'share_limits_mode'>): ShareLimits {
  return {
    ratioLimit: schedule.ratio ?? NO_LIMIT,
    seedingTimeLimit: schedule.seedingMinutes ?? NO_LIMIT,
    inactiveSeedingTimeLimit: NO_LIMIT,
    shareLimitAction: schedule.withFiles ? 'RemoveWithContent' : 'Remove',
    ...(torrent.share_limits_mode !== undefined && { shareLimitsMode: 'MatchAny' }),
  }
}

// What a cancel puts back: qBittorrent's global limits.
export function globalLimits(torrent: Pick<Torrent, 'share_limits_mode'>): ShareLimits {
  return parseShareLimits({ mode: 'global', ratio: '', seedingMinutes: '', inactiveMinutes: '', action: 'Default', ...(torrent.share_limits_mode !== undefined && { limitsMode: 'Default' }) })!
}

// Each torrent's limits as they are now, grouped so Undo sends one request per set of values.
// Read as qBittorrent sends them: through the form, "global" parts would come back as "none".
export function currentLimitGroups(torrents: readonly (LimitFields & Pick<Torrent, 'hash'>)[]): { hashes: string[]; limits: ShareLimits }[] {
  const groups = new Map<string, { hashes: string[]; limits: ShareLimits }>()
  for (const torrent of torrents) {
    const limits: ShareLimits = {
      ratioLimit: torrent.ratio_limit,
      seedingTimeLimit: torrent.seeding_time_limit,
      inactiveSeedingTimeLimit: torrent.inactive_seeding_time_limit ?? -2,
      shareLimitAction: torrent.share_limit_action ?? 'Default',
      ...(torrent.share_limits_mode !== undefined && { shareLimitsMode: torrent.share_limits_mode }),
    }
    const key = JSON.stringify(limits)
    const group = groups.get(key)
    if (group) group.hashes.push(torrent.hash)
    else groups.set(key, { hashes: [torrent.hash], limits })
  }
  return [...groups.values()]
}

// Whether a torrent is already past the terms, so qBittorrent deletes it at its next check.
export function isPastSchedule(torrent: Pick<Torrent, 'ratio' | 'seeding_time' | 'progress'>, schedule: DeleteSchedule): boolean {
  if (torrent.progress < 1) return false
  return (schedule.ratio !== null && ratioValue(torrent.ratio) >= schedule.ratio)
    || (schedule.seedingMinutes !== null && torrent.seeding_time / 60 >= schedule.seedingMinutes)
}

// Seconds of seeding left, or null without a seeding time.
export function seedingLeft(torrent: Pick<Torrent, 'seeding_time'>, schedule: DeleteSchedule): number | null {
  return schedule.seedingMinutes === null ? null : Math.max(0, schedule.seedingMinutes * 60 - torrent.seeding_time)
}

// The dialog's boxes: days (decimals allowed) and a ratio. A blank box is no term.
export interface ScheduleFields { days: string; ratio: string }

export function parseScheduleFields(fields: ScheduleFields, withFiles: boolean): DeleteSchedule | null {
  const read = (text: string) => {
    const trimmed = text.trim()
    if (!trimmed) return null
    const value = typedNumber(trimmed)
    return Number.isFinite(value) && value >= 0 ? value : undefined
  }
  const days = read(fields.days)
  const ratio = read(fields.ratio)
  if (days === undefined || ratio === undefined || (days === null && ratio === null)) return null
  // qBittorrent counts seeding time in whole minutes. It reads more than fit in 32 bits as 0, and
  // would delete at once.
  const seedingMinutes = days === null ? null : Math.round(days * 1440)
  if (seedingMinutes !== null && seedingMinutes >= 2 ** 31) return null
  return { seedingMinutes, ratio, withFiles }
}

// Four decimals, so the minutes come back the same.
export const fieldsOf = (schedule: DeleteSchedule): ScheduleFields => ({
  days: schedule.seedingMinutes === null ? '' : String(Number((schedule.seedingMinutes / 1440).toFixed(4))),
  ratio: schedule.ratio === null ? '' : String(schedule.ratio),
})

// The last terms come back next time. The box itself always starts unticked.
const FIELDS_KEY = 'qbminimal.deleteLater'
const DEFAULT_FIELDS: ScheduleFields = { days: '7', ratio: '1.0' }

export function rememberedFields(): ScheduleFields {
  try {
    const stored = JSON.parse(readStored(FIELDS_KEY) ?? 'null') as Partial<ScheduleFields> | null
    if (stored && typeof stored.days === 'string' && typeof stored.ratio === 'string') return { days: stored.days, ratio: stored.ratio }
  } catch { /* falls back to the defaults */ }
  return DEFAULT_FIELDS
}

export const rememberFields = (fields: ScheduleFields) => writeStored(FIELDS_KEY, JSON.stringify(fields))

// The torrents' shared schedule, when every one has the same.
export function sharedSchedule(torrents: readonly LimitFields[]): DeleteSchedule | null {
  const first = torrents[0] && scheduleOf(torrents[0])
  if (!first) return null
  const key = JSON.stringify(first)
  return torrents.every(torrent => JSON.stringify(scheduleOf(torrent)) === key) ? first : null
}
