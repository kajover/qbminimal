import { currentLanguage } from '@/i18n'

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']

// Binary sizes with at most one decimal, dropping a trailing ".0": 1536 -> "1.5 KB", 1024 -> "1 KB".
// From 1000 of a unit it moves to the next ("1 MB", not "1011.3 KB"), so a value never needs more
// than "999.9" and fits the room the cards and header keep for it.
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  let value = bytes
  let unit = 0
  while (Math.round(value * 10) / 10 >= 1000 && unit < BYTE_UNITS.length - 1) {
    value /= 1024
    unit++
  }
  const rounded = Math.round(value * 10) / 10
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)} ${BYTE_UNITS[unit]}`
}

// Two units at most, such as "2d 3h" or "5m 10s". No upper limit: time active and seeding time
// pass qBittorrent's 100-day "infinite" ETA value (8640000) and must still show. ETAs use formatEta.
export function formatDuration(seconds: number | undefined): string {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return '-'
  const units: [number, string][] = [[86400, 'd'], [3600, 'h'], [60, 'm'], [1, 's']]
  const parts: string[] = []
  let rest = Math.floor(seconds)
  for (const [size, label] of units) {
    const count = Math.floor(rest / size)
    rest -= count * size
    if (count > 0 || (parts.length > 0 && parts.length < 2)) parts.push(`${count}${label}`)
    if (parts.length === 2) break
  }
  return parts.length ? parts.join(' ') : '0s'
}

// Compact local date and time, like 2026-11-06 09:41. Unset times (0 or less) show as '-'.
export function formatDateTime(seconds: number | undefined): string {
  if (!seconds || seconds <= 0) return '-'
  const d = new Date(seconds * 1000)
  // A date too far off to exist.
  if (Number.isNaN(d.getTime())) return '-'
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// With the digits of the rest of the page, which some languages have others for.
const agoFormats = new Map<string, Intl.RelativeTimeFormat>()

// How long ago in words for the last day, such as "2 hours ago", in the app's language; before that,
// and for a time still to come, the date.
export function formatAgo(seconds: number, now = Date.now() / 1000): string {
  const minutes = Math.floor((now - seconds) / 60)
  if (minutes < 0 || minutes >= 24 * 60) return formatDateTime(seconds)
  const language = currentLanguage()
  let format = agoFormats.get(language)
  if (!format) agoFormats.set(language, format = new Intl.RelativeTimeFormat(`${language}-u-nu-latn`))
  return minutes < 60 ? format.format(-Math.max(minutes, 1), 'minute') : format.format(-Math.floor(minutes / 60), 'hour')
}

// qBittorrent sends -1 for a ratio without end: something uploaded, nothing downloaded.
export const ratioValue = (ratio: number) => (ratio < 0 ? Infinity : ratio)
export const formatRatio = (ratio: number) => (ratioValue(ratio) === Infinity ? '∞' : ratio.toFixed(2))

// A share of 0 to 1 in percent. 0.29 * 100 is 28.999999999999996, which would show as 28%; what is
// nearly done still stays below 100.
export const percentOf = (share: number) => Number((share * 100).toFixed(9))
export const wholePercent = (share: number) => Math.floor(percentOf(share))

// A count with the app language's separators, not the browser's: 1,234 reads as a fraction in German.
// The digits stay those of the rest of the page.
export const formatCount = (count: number) => count.toLocaleString(`${currentLanguage()}-u-nu-latn`)

// A speed limit in whole KiB/s, for a field. At least 1 for any limit, as 0 means unlimited.
export const toKiB = (bytes: number) => (bytes > 0 ? String(Math.max(1, Math.round(bytes / 1024))) : '0')
// Back to the bytes to send. qBittorrent keeps them in 32 bits: a larger limit would start again from 0.
export const fromKiB = (kib: number) => Math.min(Math.round(kib * 1024), 2 ** 31 - 1)

// A torrent's name for a notification: a long one keeps its start and its end, so the words around
// it stay readable. Counted in whole characters, so an emoji isn't cut in half,
// and without the dots or spaces beside the cut.
export const shortName = (name: string) => {
  const letters = [...name]
  return letters.length <= 40 ? name : `${letters.slice(0, 24).join('').replace(/[\s._-]+$/, '')}…${letters.slice(-14).join('').replace(/^[\s._-]+/, '')}`
}
