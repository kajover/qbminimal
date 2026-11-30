import { t } from '@/i18n'
// How a torrent's state reads and looks in the list.

// qBittorrent 5 says 'stopped' where 4.x said 'paused'.
export const isStoppedState = (state: string): boolean => /^(paused|stopped)/.test(state)

type Tone = 'blue' | 'green' | 'yellow' | 'red' | 'muted'

function stateTone(state: string, completedOn: number): Tone {
  if (isStoppedState(state) && completedOn > 0) return 'green'
  if (state === 'downloading' || state === 'forcedDL' || state === 'metaDL' || state === 'forcedMetaDL') return 'blue'
  if (state === 'uploading' || state === 'forcedUP' || state === 'checkingUP' || state === 'completed' || state === 'seeding') return 'green'
  if (isStoppedState(state)) return 'yellow'
  if (state === 'error' || state === 'missingFiles') return 'red'
  return 'muted'
}

// Each color is marked "tint", so the Monochrome choice under Settings > App can make it plain
// (see index.css): "tint-fill" for a filled pill, "tint-border" for a bordered one.
const TEXT: Record<Tone, string> = {
  blue: 'tint text-blue-500',
  green: 'tint text-green-500',
  yellow: 'tint text-yellow-500',
  red: 'tint text-red-500',
  muted: 'tint text-muted-foreground',
}

export const getStateColor = (state: string, completedOn: number): string => TEXT[stateTone(state, completedOn)]
// Status pills in qui's shape (a small bordered box) and in the states' colors. As in qui, the
// usual moving, waiting and failed states are filled, with a tint of their color: downloading,
// seeding, stalled, queued, paused (qBittorrent 4) and errors. The rest, such as stopped (completed
// too), checking, moving and forced, only have a border in their color. Every color is marked
// "tint", so Monochrome under Settings > App makes it plain (index.css).
const FILLED_STATES = new Set(['downloading', 'uploading', 'stalledDL', 'stalledUP', 'queuedDL', 'queuedUP', 'pausedDL', 'pausedUP', 'error', 'missingFiles'])

const FILLED: Record<Tone, string> = {
  blue: 'tint tint-fill border-transparent bg-blue-500/15 text-blue-600 dark:text-blue-400',
  green: 'tint tint-fill border-transparent bg-green-500/15 text-green-700 dark:text-green-400',
  yellow: 'tint tint-fill border-transparent bg-yellow-500/15 text-yellow-700 dark:text-yellow-400',
  red: 'tint tint-fill border-transparent bg-red-500/15 text-red-600 dark:text-red-400',
  muted: 'tint tint-fill border-transparent bg-muted text-muted-foreground',
}

const BORDERED: Record<Tone, string> = {
  blue: 'tint tint-border border-blue-500/60 text-blue-600 dark:text-blue-400',
  green: 'tint tint-border border-green-600/70 text-green-700 dark:border-green-500/70 dark:text-green-400',
  yellow: 'tint tint-border border-yellow-500/70 text-yellow-700 dark:text-yellow-400',
  red: 'tint tint-border border-red-500/60 text-red-600 dark:text-red-400',
  muted: 'tint tint-border text-muted-foreground',
}

// The pill's shape and colors. The compact table and the cards make it lower, as qui's dense rows
// do (COMPACT_ROWS finds it by its data-pill mark).
export const getStatePill = (state: string, completedOn: number): string =>
  `inline-flex w-fit max-w-full items-center rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${(FILLED_STATES.has(state) ? FILLED : BORDERED)[stateTone(state, completedOn)]}`

const LABELS: Record<string, string> = {
  downloading: 'Downloading',
  pausedDL: 'Paused',
  pausedUP: 'Paused',
  stoppedDL: 'Stopped',
  stoppedUP: 'Stopped',
  uploading: 'Seeding',
  completed: 'Completed',
  seeding: 'Seeding',
  stalledDL: 'Stalled',
  stalledUP: 'Stalled',
  checkingUP: 'Checking',
  checkingDL: 'Checking',
  error: 'Error',
  forcedDL: 'Forced DL',
  forcedUP: 'Forced UP',
  forcedMetaDL: 'Meta DL',
  metaDL: 'Meta DL',
  allocating: 'Allocating',
  checkingResumeData: 'Checking',
  moving: 'Moving',
  missingFiles: 'Missing Files',
  queuedDL: 'Queued',
  queuedUP: 'Queued',
}

// Every label a torrent's status can show, in the current language, so its column can fit them.
export const stateLabels = (): string[] => [...new Set([...Object.values(LABELS), 'Completed'])].map(label => t(label))

export function getStateLabel(state: string, completedOn: number): string {
  if (isStoppedState(state) && completedOn > 0) return t('Completed')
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
