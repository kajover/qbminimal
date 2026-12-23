import type { Torrent } from '@/types'

// qBittorrent's special values for a torrent's ratio and time limits.
const USE_GLOBAL_LIMIT = -2
export const NO_LIMIT = -1
const DEFAULT_LIMIT_ACTION = 'Default'

export type ShareLimitMode = 'global' | 'none' | 'custom'

export interface ShareLimits {
  ratioLimit: number
  seedingTimeLimit: number
  inactiveSeedingTimeLimit: number
  shareLimitAction: string
  // Whether any one limit or all of them must be reached. Required by Web API 2.15.3 and newer.
  shareLimitsMode?: string
}

export interface ShareLimitForm {
  mode: ShareLimitMode
  ratio: string
  seedingMinutes: string
  inactiveMinutes: string
  action: string
  // Only set when qBittorrent reports it, from Web API 2.15.3.
  limitsMode?: string
  // Boxes left blank that use qBittorrent's global value: saved as global again, not as no limit.
  inherited?: LimitBox[]
}

export type LimitBox = 'ratio' | 'seedingMinutes' | 'inactiveMinutes'

// As qBittorrent takes them, for a torrent or a category. qBittorrent 5.2 rejects a change unless
// every value is sent, the action included, and Web API 2.15.3 also requires the limits mode.
// Older versions ignore the mode.
export const shareLimitParams = (limits: ShareLimits) => ({
  ratioLimit: limits.ratioLimit,
  seedingTimeLimit: limits.seedingTimeLimit,
  inactiveSeedingTimeLimit: limits.inactiveSeedingTimeLimit,
  shareLimitAction: limits.shareLimitAction,
  shareLimitsMode: limits.shareLimitsMode ?? 'Default',
})

type TorrentLimits = Pick<Torrent, 'ratio_limit' | 'seeding_time_limit' | 'inactive_seeding_time_limit' | 'share_limit_action' | 'share_limits_mode'>

const toField = (limit: number) => (limit >= 0 ? String(limit) : '')

export function getShareLimitForm(torrent: TorrentLimits): ShareLimitForm {
  // Older qBittorrent versions don't send an inactive limit.
  const inactive = torrent.inactive_seeding_time_limit ?? USE_GLOBAL_LIMIT
  const noInactive = torrent.inactive_seeding_time_limit === undefined || inactive === NO_LIMIT
  const limits = [torrent.ratio_limit, torrent.seeding_time_limit]

  // The global limits with an action or a mode of its own is a choice too, which 'global' would undo.
  const ownRules = [torrent.share_limit_action, torrent.share_limits_mode].some(rule => rule !== undefined && rule !== DEFAULT_LIMIT_ACTION)

  const mode: ShareLimitMode = limits.every(limit => limit === USE_GLOBAL_LIMIT) && inactive === USE_GLOBAL_LIMIT && !ownRules
    ? 'global'
    : limits.every(limit => limit === NO_LIMIT) && noInactive
      ? 'none'
      : 'custom'

  return {
    mode,
    ratio: toField(torrent.ratio_limit),
    seedingMinutes: toField(torrent.seeding_time_limit),
    inactiveMinutes: toField(inactive),
    action: torrent.share_limit_action ?? DEFAULT_LIMIT_ACTION,
    ...(torrent.share_limits_mode !== undefined && { limitsMode: torrent.share_limits_mode }),
    inherited: ([['ratio', torrent.ratio_limit], ['seedingMinutes', torrent.seeding_time_limit], ['inactiveMinutes', inactive]] as const)
      .filter(([, limit]) => limit === USE_GLOBAL_LIMIT).map(([box]) => box),
  }
}

// A blank box means no limit. Returns null when a box holds an invalid value.
function parseLimit(text: string, wholeNumber: boolean, inherited = false): number | null {
  const trimmed = text.trim()
  if (!trimmed) return inherited ? USE_GLOBAL_LIMIT : NO_LIMIT
  const value = Number(trimmed)
  // qBittorrent reads more minutes than fit in 32 bits as 0, which is reached at once.
  if (!Number.isFinite(value) || value < 0 || (wholeNumber && (!Number.isInteger(value) || value >= 2 ** 31))) return null
  return value
}

export function parseShareLimits(form: ShareLimitForm): ShareLimits | null {
  if (form.mode !== 'custom') {
    const limit = form.mode === 'global' ? USE_GLOBAL_LIMIT : NO_LIMIT
    return { ratioLimit: limit, seedingTimeLimit: limit, inactiveSeedingTimeLimit: limit, shareLimitAction: DEFAULT_LIMIT_ACTION, ...(form.limitsMode !== undefined && { shareLimitsMode: DEFAULT_LIMIT_ACTION }) }
  }

  const inherits = (box: LimitBox) => form.inherited?.includes(box) ?? false
  const ratioLimit = parseLimit(form.ratio, false, inherits('ratio'))
  const seedingTimeLimit = parseLimit(form.seedingMinutes, true, inherits('seedingMinutes'))
  const inactiveSeedingTimeLimit = parseLimit(form.inactiveMinutes, true, inherits('inactiveMinutes'))
  if (ratioLimit === null || seedingTimeLimit === null || inactiveSeedingTimeLimit === null) return null

  return { ratioLimit, seedingTimeLimit, inactiveSeedingTimeLimit, shareLimitAction: form.action, ...(form.limitsMode !== undefined && { shareLimitsMode: form.limitsMode }) }
}
