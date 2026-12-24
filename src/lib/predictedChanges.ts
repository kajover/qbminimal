import type { ApiClient } from '@/lib/api'
import { parseTags } from '@/lib/torrentFilters'
import { sortNames } from '@/lib/collate'
import { isStoppedState } from '@/lib/torrentState'
import type { ShareLimits } from '@/lib/shareLimits'
import type { Torrent } from '@/types'

// Torrent actions show on the rows at once, as in qui, rather than after qBittorrent's next
// answer. Each action predicts the fields it changes; a refused request puts the old values back.
// A prediction is held over refreshes that were asked for before qBittorrent took the action,
// so a late answer can't show the old value for a moment.

// The fields a torrent gets, or null when it goes from the list.
type Prediction = (torrent: Torrent) => Partial<Torrent> | null

interface Held {
  // Per torrent: the predicted fields (null: removed) and what they were before.
  after: Map<string, Partial<Torrent> | null>
  before: Map<string, Torrent>
  // What qBittorrent sent for those fields while the prediction was held. It sends only changes,
  // so these are put in when the prediction goes, or they'd be lost.
  sent: Map<string, Partial<Torrent>>
  // When qBittorrent answered; until then, Infinity.
  settledAt: number
}

// How long after qBittorrent's answer a refresh still may show the state from before it: the
// action itself is done at once, but some states follow a moment later.
const SETTLE_MS = 500

const held = new Set<Held>()
type Torrents = Record<string, Torrent>
let cache: { read: () => Torrents | undefined; write: (change: (torrents: Torrents) => Torrents) => void } | null = null

// After signing out: nothing predicted for one session is laid over the next.
export function forgetPredictions() {
  held.clear()
}

// Where the list lives. Without it (tests, before the app starts), actions predict nothing.
export function setPredictionCache(target: typeof cache) {
  cache = target
}

function predict(hashes: string[], prediction: Prediction): Held | null {
  const torrents = cache?.read()
  if (!torrents) return null
  const entry: Held = { after: new Map(), before: new Map(), sent: new Map(), settledAt: Infinity }
  for (const hash of hashes) {
    const torrent = torrents[hash]
    if (!torrent) continue
    const change = prediction(torrent)
    // An empty change predicts nothing, so qBittorrent's next answer decides.
    if (change && !Object.keys(change).length) continue
    entry.after.set(hash, change)
    entry.before.set(hash, torrent)
  }
  if (!entry.after.size) return null
  held.add(entry)
  cache!.write(current => applyEntry(current, entry))
  return entry
}

function applyEntry(torrents: Torrents, entry: Held): Torrents {
  const next = { ...torrents }
  for (const [hash, change] of entry.after) {
    if (change === null) delete next[hash]
    else if (next[hash]) next[hash] = { ...next[hash], ...change }
  }
  return next
}

// The fields that still have their predicted value, as they were before or as qBittorrent sent them since.
function oldValues(entry: Held, hash: string, change: Partial<Torrent>, torrent: Torrent): Partial<Torrent> {
  const before = entry.before.get(hash)!
  const sent = entry.sent.get(hash) ?? {}
  const keys = (Object.keys(change) as (keyof Torrent)[]).filter(key => torrent[key] === change[key])
  return Object.fromEntries(keys.map(key => [key, key in sent ? sent[key] : before[key]]))
}

// Puts back what a refused action changed, unless qBittorrent has changed it since.
function undo(entry: Held) {
  // An action made on top of this one took its values for the old ones. If that's refused too, it
  // has to go back to those from before both.
  let later = false
  for (const other of held) {
    if (other === entry) later = true
    else if (later) {
      for (const [hash, change] of entry.after) {
        const torrent = other.before.get(hash)
        if (change && torrent) other.before.set(hash, { ...torrent, ...oldValues(entry, hash, change, torrent) })
      }
    }
  }
  held.delete(entry)
  cache?.write(current => {
    const next = { ...current }
    for (const [hash, change] of entry.after) {
      const before = entry.before.get(hash)!
      if (change === null) {
        if (!next[hash]) next[hash] = { ...before, ...entry.sent.get(hash) }
        continue
      }
      const torrent = next[hash]
      if (!torrent) continue
      next[hash] = { ...torrent, ...oldValues(entry, hash, change, torrent) }
    }
    return next
  })
}

// An action made before this one but answered later no longer decides what this one changed: its
// prediction would be laid over the newer value and stay, as qBittorrent sends only changes.
function dropOlder(entry: Held) {
  for (const older of held) {
    if (older === entry) return
    for (const [hash, change] of entry.after) {
      const olderChange = older.after.get(hash)
      if (!change || !olderChange) continue
      const left = Object.fromEntries(Object.entries(olderChange).filter(([key]) => !(key in change)))
      if (Object.keys(left).length) older.after.set(hash, left)
      else older.after.delete(hash)
      const sent = older.sent.get(hash)
      if (sent) older.sent.set(hash, Object.fromEntries(Object.entries(sent).filter(([key]) => !(key in change))))
    }
  }
}

// Called with each refresh of the list, the fields it brought, and when it was asked for:
// predictions it may predate are laid over it again; those it can't predate are let go, with
// what qBittorrent sent meanwhile.
export function keepPredictions(torrents: Torrents, askedAt: number, changes: Record<string, Partial<Torrent>>): Torrents {
  let result = torrents
  for (const entry of held) {
    for (const [hash, change] of entry.after) {
      const sent = changes[hash]
      if (!sent) continue
      // A torrent predicted gone keeps all it was sent, in case the delete is refused.
      if (!change) {
        entry.sent.set(hash, { ...entry.sent.get(hash), ...sent })
        continue
      }
      const kept = Object.fromEntries(Object.keys(change).filter(key => key in sent).map(key => [key, sent[key as keyof Torrent]]))
      if (Object.keys(kept).length) entry.sent.set(hash, { ...entry.sent.get(hash), ...kept })
    }
    if (askedAt < entry.settledAt + SETTLE_MS) continue
    dropOlder(entry)
    held.delete(entry)
    // One copy of the list, not one per torrent: a stop on 10,000 torrents sends 10,000 states.
    if (entry.sent.size) {
      result = { ...result }
      for (const [hash, sent] of entry.sent) {
        if (result[hash]) result[hash] = { ...result[hash], ...sent }
      }
    }
  }
  // After those let go, which may be newer and have decided some of the same fields.
  for (const entry of held) result = applyEntry(result, entry)
  return result
}

function predicted<A extends unknown[]>(send: (...args: A) => Promise<unknown>, change: (...args: A) => [string[], Prediction]) {
  return async (...args: A) => {
    const entry = predict(...change(...args))
    try {
      const result = await send(...args)
      if (entry) entry.settledAt = performance.now()
      return result
    } catch (error) {
      if (entry) undo(entry)
      throw error
    }
  }
}

const finished = (torrent: Torrent) => torrent.progress >= 1
// qBittorrent reports Error, Missing files, Moving and Checking over Stopped or Forced, and a
// status it doesn't change is never sent again: predicted on such a torrent, a wrong one would
// stay. So only plainly running or stopped torrents get a predicted status.
const PLAIN_STATES = new Set(['uploading', 'stalledUP', 'queuedUP', 'forcedUP', 'downloading', 'stalledDL', 'queuedDL', 'forcedDL', 'stoppedUP', 'stoppedDL', 'pausedUP', 'pausedDL'])
const plain = (torrent: Torrent) => PLAIN_STATES.has(torrent.state)
const stoppedState = (torrent: Torrent) => (torrent.state.startsWith('paused') ? 'paused' : 'stopped') + (finished(torrent) ? 'UP' : 'DL')
// The state a torrent goes back to once it's no longer forced. When the F was only predicted, and
// qBittorrent never reported it, it sends no state either: then it's the one from before. Else by its
// speed, until qBittorrent says more, such as Queued.
function unforced(torrent: Torrent): string {
  for (const entry of held) {
    if (!entry.after.get(torrent.hash)?.state?.startsWith('forced')) continue
    const real: string | undefined = entry.sent.get(torrent.hash)?.state ?? entry.before.get(torrent.hash)?.state
    if (real && !real.startsWith('forced') && !isStoppedState(real)) return real
  }
  if (torrent.state === 'forcedMetaDL') return 'metaDL'
  if (finished(torrent)) return torrent.upspeed > 0 ? 'uploading' : 'stalledUP'
  return torrent.dlspeed > 0 ? 'downloading' : 'stalledDL'
}
const joinTags = (tags: string[]) => sortNames(new Set(tags)).join(', ')

// Only fields the torrent reports, so a prediction never adds one qBittorrent doesn't send.
function known(torrent: Torrent, fields: Partial<Torrent>): Partial<Torrent> {
  return Object.fromEntries(Object.entries(fields).filter(([key, value]) => key in torrent && value !== undefined)) as Partial<Torrent>
}

const PREDICTIONS: { [K in keyof ApiClient]?: (...args: Parameters<ApiClient[K]>) => [string[], Prediction] } = {
  pauseTorrents: hashes => [hashes, t => (isStoppedState(t.state) || !plain(t) ? {} : { state: stoppedState(t), dlspeed: 0, upspeed: 0 })],
  // Stalled until qBittorrent says more: the torrent has started but moves nothing yet.
  resumeTorrents: hashes => [hashes, t => (isStoppedState(t.state) ? { state: finished(t) ? 'stalledUP' : 'stalledDL' } : {})],
  setForceStart: (hashes, value) => [hashes, t => ({
    force_start: value,
    ...(value ? plain(t) && { state: finished(t) ? 'forcedUP' : 'forcedDL' } : t.state.startsWith('forced') && { state: unforced(t) }),
  })],
  toggleSequentialDownload: hashes => [hashes, t => ({ seq_dl: !t.seq_dl })],
  toggleFirstLastPiecePrio: hashes => [hashes, t => ({ f_l_piece_prio: !t.f_l_piece_prio })],
  // qBittorrent turns it on only for finished torrents.
  setSuperSeeding: (hashes, value) => [hashes, t => (finished(t) || !value ? { super_seeding: value } : {})],
  setAutoManagement: (hashes, enable) => [hashes, () => ({ auto_tmm: enable })],
  setCategory: (hashes, category) => [hashes, () => ({ category })],
  // Nothing when no tag changes: qBittorrent then sends none back to correct the order.
  addTags: (hashes, tags) => [hashes, t => {
    const current = parseTags(t.tags)
    return tags.every(tag => current.includes(tag)) ? {} : { tags: joinTags([...current, ...tags]) }
  }],
  removeTags: (hashes, tags) => [hashes, t => {
    const current = parseTags(t.tags)
    return current.some(tag => tags.includes(tag)) ? { tags: joinTags(current.filter(tag => !tags.includes(tag))) } : {}
  }],
  renameTorrent: (hash, name) => [[hash], () => ({ name })],
  setDownloadLimit: (hashes, limit) => [hashes, () => ({ dl_limit: Math.max(limit, 0) })],
  setUploadLimit: (hashes, limit) => [hashes, () => ({ up_limit: Math.max(limit, 0) })],
  setShareLimits: (hashes, limits: ShareLimits) => [hashes, t => known(t, {
    ratio_limit: limits.ratioLimit,
    seeding_time_limit: limits.seedingTimeLimit,
    inactive_seeding_time_limit: limits.inactiveSeedingTimeLimit,
    share_limit_action: limits.shareLimitAction,
    share_limits_mode: limits.shareLimitsMode,
  })],
  deleteTorrents: hashes => [hashes, () => null],
}

// The client with predicted actions. Every other call goes to it unchanged.
export function withPredictions(client: ApiClient): ApiClient {
  const wrapped = new Map<PropertyKey, unknown>()
  return new Proxy(client, {
    get(target, key) {
      const value: unknown = Reflect.get(target, key, target)
      if (typeof value !== 'function') return value
      if (!wrapped.has(key)) {
        const send = (value as (...args: unknown[]) => Promise<unknown>).bind(target)
        const change = PREDICTIONS[key as keyof ApiClient] as ((...args: unknown[]) => [string[], Prediction]) | undefined
        wrapped.set(key, change ? predicted(send, change) : send)
      }
      return wrapped.get(key)
    },
  })
}
