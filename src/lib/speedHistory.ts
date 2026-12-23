import { createSignal } from '@/lib/signal'

// Download and upload speeds over the last minutes, kept while the page is open, for the graph
// in the statistics. Each sync/maindata reply adds one sample; `replace` corrects the latest instead.

export interface SpeedSample {
  time: number
  down: number
  up: number
}

// Ten minutes, however often samples come. Those from before the clock was set back are dropped too.
export const HISTORY_TIME = 10 * 60_000

let samples: SpeedSample[] = []
const changes = createSignal()

const withSample = (list: SpeedSample[], sample: SpeedSample, replace: boolean) => {
  const last = list.at(-1)
  return replace && last ? [...list.slice(0, -1), { ...sample, time: last.time }] : [...list.filter(s => s.time <= sample.time && sample.time - s.time < HISTORY_TIME), sample]
}

export function recordSpeeds(sample: SpeedSample, replace = false) {
  samples = withSample(samples, sample, replace)
  changes.notify()
}

export const getSpeedHistory = () => samples

// Each open torrent's own speeds, kept from when its details first open until the page closes.
// Only watched torrents are recorded, so a long list costs nothing.
const watched = new Map<string, number>()
const torrentSamples = new Map<string, SpeedSample[]>()
const EMPTY: SpeedSample[] = []

export function watchTorrentSpeeds(hash: string) {
  watched.set(hash, (watched.get(hash) ?? 0) + 1)
  return () => {
    const count = (watched.get(hash) ?? 1) - 1
    if (count > 0) watched.set(hash, count)
    else watched.delete(hash)
  }
}

export function recordTorrentSpeeds(time: number, torrents: Record<string, { dlspeed?: number; upspeed?: number }>, replace = false) {
  if (!watched.size) return
  for (const hash of watched.keys()) {
    const torrent = torrents[hash]
    if (!torrent) continue
    const list = torrentSamples.get(hash) ?? []
    torrentSamples.set(hash, withSample(list, { time, down: torrent.dlspeed ?? 0, up: torrent.upspeed ?? 0 }, replace))
  }
  changes.notify()
}

export const getTorrentSpeedHistory = (hash: string) => torrentSamples.get(hash) ?? EMPTY

export const onSpeedHistory = changes.subscribe

// A round top for the graph's scale: 1, 2, or 5 times a power of ten, at least the given value.
export function niceCeiling(value: number) {
  if (value <= 0) return 1
  const power = 10 ** Math.floor(Math.log10(value))
  const step = [1, 2, 5, 10].find(multiple => multiple * power >= value) ?? 10
  return step * power
}
