import { t } from '@/i18n'
// How a torrent's state reads and looks in the list.

// qBittorrent 5 says 'stopped' where 4.x said 'paused'.
export const isStoppedState = (state: string): boolean => /^(paused|stopped)/.test(state)

// What starting changes: stopped torrents, and failed ones, which qBittorrent then tries again.
export const isStartable = (state: string): boolean => isStoppedState(state) || state === 'error' || state === 'missingFiles'

// Queued and checking torrents don't contact trackers either, and qBittorrent ignores the request.
export const isReannounceable = (state: string): boolean => !isStoppedState(state) && !/^(queued|checking)/.test(state)

// Stopped with everything downloaded, which qBittorrent calls Completed. One finished before may miss
// something again, after more of its files were picked or a check: it's stoppedDL then.
export const isStoppedComplete = (state: string): boolean => isStoppedState(state) && state.endsWith('UP')

type Tone = 'blue' | 'green' | 'yellow' | 'red' | 'muted'

function stateTone(state: string): Tone {
  if (isStoppedComplete(state)) return 'green'
  if (state === 'downloading' || state === 'forcedDL' || state === 'metaDL' || state === 'forcedMetaDL') return 'blue'
  if (state === 'uploading' || state === 'forcedUP' || state === 'checkingUP') return 'green'
  if (isStoppedState(state)) return 'yellow'
  if (state === 'error' || state === 'missingFiles' || state === 'unknown') return 'red'
  return 'muted'
}

// Status pills in qui's shape (a small bordered box) and in the states' colors. As in qui, the
// usual moving, waiting and failed states are filled, with a tint of their color: downloading,
// seeding, stalled, queued, paused (qBittorrent 4) and errors. The rest, such as stopped (completed
// too), checking, moving and forced, only have a border in their color. Every color is marked
// "tint", so Monochrome under Settings > App makes it plain (index.css).
const FILLED_STATES = new Set(['downloading', 'uploading', 'stalledDL', 'stalledUP', 'queuedDL', 'queuedUP', 'pausedDL', 'pausedUP', 'error', 'missingFiles', 'unknown'])

// The text color of each tone, shared by the pill and the icon.
const TEXT: Record<Tone, string> = {
  blue: 'text-blue-600 dark:text-blue-400',
  green: 'text-green-700 dark:text-green-400',
  yellow: 'text-yellow-700 dark:text-yellow-400',
  red: 'text-red-600 dark:text-red-400',
  muted: 'text-muted-foreground',
}

const FILLED: Record<Tone, string> = {
  blue: 'bg-blue-500/15',
  green: 'bg-green-500/15',
  yellow: 'bg-yellow-500/15',
  red: 'bg-red-500/15',
  muted: 'bg-muted',
}

const BORDERED: Record<Tone, string> = {
  blue: 'border-blue-500/60',
  green: 'border-green-600/70 dark:border-green-500/70',
  yellow: 'border-yellow-500/70',
  red: 'border-red-500/60',
  muted: '',
}

// The pill's shape and colors. The compact table and the cards make it lower, as qui's dense rows
// do (COMPACT_ROWS finds it by its data-pill mark).
export function getStatePill(state: string): string {
  const tone = stateTone(state)
  const colors = FILLED_STATES.has(state) ? `tint-fill border-transparent ${FILLED[tone]}` : `tint-border ${BORDERED[tone]}`
  return `inline-flex w-fit max-w-full items-center rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap tint ${colors} ${TEXT[tone]}`
}

// Status icons in their pill's colors: the glyph in the pill's text color; the circle filled with
// the pill's tint (no outline) where the pill is filled, else outlined 1px in the pill's border
// color (see RING). 1.5 of the icon's 24 units is 1px at 16px, as thick as the pill's border;
// filled, the disc reaches as far as the outline's outer edge. "tint-icon-*" lets Monochrome
// make it plain.
const DISC: Record<Tone, string> = {
  blue: '[&>circle:first-child]:fill-blue-500/15',
  green: '[&>circle:first-child]:fill-green-500/15',
  yellow: '[&>circle:first-child]:fill-yellow-500/15',
  red: '[&>circle:first-child]:fill-red-500/15',
  muted: '[&>circle:first-child]:fill-muted',
}

// Exactly the pill's border colors (BORDERED): a ring of the same width in the same color looks
// the same. Stronger ones looked darker than the border, even close up.
const RING: Record<Tone, string> = {
  blue: '[&>circle:first-child]:stroke-blue-500/60',
  green: '[&>circle:first-child]:stroke-green-600/70 dark:[&>circle:first-child]:stroke-green-500/70',
  yellow: '[&>circle:first-child]:stroke-yellow-500/70',
  red: '[&>circle:first-child]:stroke-red-500/60',
  muted: '[&>circle:first-child]:stroke-border',
}

export function getStateIconStyle(state: string): string {
  const tone = stateTone(state)
  const circle = FILLED_STATES.has(state)
    ? `tint-icon-fill [&>circle:first-child]:[r:10.75] [&>circle:first-child]:stroke-transparent ${DISC[tone]}`
    : `tint-icon-border [&>circle:first-child]:[stroke-width:1.5] ${RING[tone]}`
  return `tint ${circle} ${TEXT[tone]}`
}

// qBittorrent's own words, with (F) for forced in round brackets as in qui. A torrent seeding with
// nobody to upload to is Seeding there too, its icon and pill in grey.
const LABELS: Record<string, string> = {
  downloading: 'Downloading',
  pausedDL: 'Paused',
  pausedUP: 'Paused',
  stoppedDL: 'Stopped',
  stoppedUP: 'Stopped',
  uploading: 'Seeding',
  stalledDL: 'Stalled',
  stalledUP: 'Seeding',
  checkingUP: 'Checking',
  checkingDL: 'Checking',
  error: 'Errored',
  unknown: 'Unknown',
  forcedDL: '(F) Downloading',
  forcedUP: '(F) Seeding',
  forcedMetaDL: '(F) Downloading metadata',
  metaDL: 'Downloading metadata',
  allocating: 'Allocating',
  checkingResumeData: 'Checking resume data',
  moving: 'Moving',
  missingFiles: 'Missing Files',
  queuedDL: 'Queued',
  queuedUP: 'Queued',
}

// The order qBittorrent sorts statuses in: downloading, seeding, waiting, stopped, then what went wrong.
const ORDER = ['forcedDL', 'downloading', 'forcedMetaDL', 'metaDL', 'allocating', 'stalledDL', 'forcedUP', 'uploading', 'stalledUP', 'checkingResumeData',
  'queuedDL', 'queuedUP', 'checkingUP', 'checkingDL', 'stoppedDL', 'pausedDL', 'stoppedUP', 'pausedUP', 'moving', 'missingFiles', 'error']
const orders = new Map(ORDER.map((state, i) => [state, i]))
// Unknown ones come first, as there.
export const stateOrder = (state: string): number => orders.get(state) ?? -1

// Every label a torrent's status can show, in the current language, so its column can fit them.
export const stateLabels = (): string[] => [...new Set([...Object.values(LABELS), 'Completed'])].map(label => t(label))

export function getStateLabel(state: string): string {
  if (isStoppedComplete(state)) return t('Completed')
  return LABELS[state] ? t(LABELS[state]) : state
}

const NEVER = 8640000
const ETA_UNITS: [seconds: number, suffix: string][] = [[86400, 'd'], [3600, 'h'], [60, 'm'], [1, 's']]

// The largest whole unit only, like "3h", to keep table cells short. qBittorrent reports 100
// days (8640000 seconds) or more when a torrent won't finish, shown as ∞.
export function formatEta(seconds: number): string {
  if (!(seconds >= 0 && seconds < NEVER)) return '∞'
  const [size, suffix] = ETA_UNITS.find(([unit]) => seconds >= unit) ?? [1, 's']
  return `${Math.floor(seconds / size)}${suffix}`
}

// Download blue and upload green, as the Downloading and Seeding statuses are, in the list, the
// cards and the details alike.
export const DOWN_SPEED_COLOR = 'tint text-blue-600 dark:text-blue-400'
export const UP_SPEED_COLOR = 'tint text-green-600 dark:text-green-500'


// Seeds or peers as "connected (in the swarm)", the way qBittorrent shows them.
export const peerPair = (connected: number, total: number) => `${Math.max(connected, 0)} (${Math.max(total, 0)})`
