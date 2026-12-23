import type { Torrent } from '@/types'

// The parts of sync/maindata's server_state the app shows. qBittorrent may add more.
export interface ServerState {
  // How often qBittorrent refreshes itself, in milliseconds.
  refresh_interval?: number
  // 'connected', 'firewalled', or 'disconnected'.
  connection_status?: string
  dht_nodes?: number
  dl_info_speed?: number
  up_info_speed?: number
  dl_info_data?: number
  up_info_data?: number
  dl_rate_limit?: number
  up_rate_limit?: number
  free_space_on_disk?: number
  alltime_dl?: number
  alltime_ul?: number
  global_ratio?: string
  total_wasted_session?: number
  total_peer_connections?: number
  read_cache_hits?: string
  read_cache_overload?: string
  write_cache_overload?: string
  total_buffers_size?: number
  queued_io_jobs?: number
  average_time_queue?: number
  total_queued_size?: number
  queueing?: boolean
  use_alt_speed_limits?: boolean
  // The last public addresses qBittorrent learned, or '' when unknown.
  last_external_address_v4?: string
  last_external_address_v6?: string
  // Web API 2.16.2 and newer: true while the whole session is paused.
  session_state?: boolean
  [key: string]: unknown
}

export interface MainData {
  rid: number
  torrents: Record<string, Torrent>
  // Each tracker URL and the hashes of the torrents that use it.
  trackers: Record<string, string[]>
  serverState: ServerState
}

export interface MainDataUpdate {
  rid?: number
  full_update?: boolean
  torrents?: Record<string, Partial<Torrent>>
  torrents_removed?: string[]
  trackers?: Record<string, string[]>
  trackers_removed?: string[]
  server_state?: Partial<ServerState>
  // Only whether they changed counts here: the app asks for them apart.
  categories?: unknown
  categories_removed?: string[]
  tags?: string[]
  tags_removed?: string[]
}

// qBittorrent sends everything once, then only the fields that changed since `rid`.
export function applyMainDataUpdate(previous: MainData | null, update: MainDataUpdate): MainData {
  const full = update.full_update || !previous
  const torrents: Record<string, Torrent> = full ? {} : { ...previous.torrents }

  for (const [hash, changes] of Object.entries(update.torrents ?? {})) {
    torrents[hash] = { ...(full ? {} : torrents[hash]), ...changes, hash } as Torrent
  }
  for (const hash of update.torrents_removed ?? []) delete torrents[hash]

  // A tracker's entry is sent whole whenever its torrent list changes.
  const trackers: Record<string, string[]> = full ? {} : { ...previous.trackers }
  for (const [url, hashes] of Object.entries(update.trackers ?? {})) trackers[url] = hashes
  for (const url of update.trackers_removed ?? []) delete trackers[url]

  return {
    rid: update.rid ?? previous?.rid ?? 0,
    torrents,
    trackers,
    serverState: { ...(full ? {} : previous.serverState), ...update.server_state },
  }
}

// qBittorrent before 5.3 can name a new torrent without its details when an answer got lost on the way,
// and then sends only what changes. The list, search and filters need the details, so such a torrent
// is left out, and rid 0 has the next refresh ask for everything. `update` is the one just applied.
export function dropIncomplete(data: MainData, update: MainDataUpdate): MainData {
  const incomplete = Object.keys(update.torrents ?? {}).filter(hash => data.torrents[hash] && data.torrents[hash].name === undefined)
  if (!incomplete.length) return data
  const torrents = { ...data.torrents }
  for (const hash of incomplete) delete torrents[hash]
  return { ...data, rid: 0, torrents }
}

// The sum of the torrents' own speeds. qBittorrent measures its global speeds separately, at another
// moment and over another span, so they rarely match the list; this sum always does.
export function totalSpeeds(torrents: Record<string, Torrent>): { down: number; up: number } {
  let down = 0
  let up = 0
  for (const torrent of Object.values(torrents)) {
    down += Math.max(torrent.dlspeed ?? 0, 0)
    up += Math.max(torrent.upspeed ?? 0, 0)
  }
  return { down, up }
}

// How long to wait before asking for news: as often as qBittorrent refreshes itself (Settings,
// Advanced), as its own Web UI does. Asking more often brings nothing new.
export const refreshEvery = (data: MainData | undefined) => Math.max(data?.serverState?.refresh_interval || 1500, 500)

const isPlain = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype
// The old list or object when all it holds is the same, so nothing is sorted or drawn again for it.
function sameOrNew(before: unknown, after: unknown): unknown {
  if (before === after || !(Array.isArray(before) && Array.isArray(after)) && !(isPlain(before) && isPlain(after))) return after
  const [old, now] = [before, after] as Record<string, unknown>[]
  const keys = Object.keys(now)
  return keys.length === Object.keys(old).length && keys.every(key => Object.is(old[key], now[key]) && key in old) ? before : after
}
// For React Query, in place of its own comparison, which goes through every field of every torrent at
// each refresh. A torrent that didn't change is the same object already.
export function shareMainData(before: unknown, after: unknown): unknown {
  if (!isPlain(before) || !isPlain(after) || !('torrents' in after)) return sameOrNew(before, after)
  return sameOrNew(before, Object.fromEntries(Object.entries(after).map(([key, value]) => [key, sameOrNew(before[key], value)])))
}
