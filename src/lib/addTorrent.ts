import type { TorrentCategory } from '@/types'
import { fromKiB } from './format'
import { NO_LIMIT, parseShareLimits, type ShareLimitForm } from './shareLimits'
import { parseTags } from './torrentFilters'
import { t } from '@/i18n'

// "" leaves the choice to qBittorrent's own defaults.
export type TriState = '' | 'true' | 'false'

export interface AddTorrentOptions {
  category: string
  tags: string
  savePath: string
  useDownloadPath: TriState
  downloadPath: string
  rename: string
  contentLayout: '' | 'Original' | 'Subfolder' | 'NoSubfolder'
  autoTMM: TriState
  start: TriState
  // Empty: as set in qBittorrent, which may be to stop.
  stopCondition: '' | 'None' | 'MetadataReceived' | 'FilesChecked'
  addToTopOfQueue: TriState
  skipChecking: boolean
  sequentialDownload: boolean
  firstLastPiecePrio: boolean
  forced: boolean
  dlLimitKiB: string
  upLimitKiB: string
  // mode "global" means qBittorrent's defaults.
  shareLimits: ShareLimitForm
}

export const DEFAULT_ADD_OPTIONS: AddTorrentOptions = {
  category: '',
  tags: '',
  savePath: '',
  useDownloadPath: '',
  downloadPath: '',
  rename: '',
  contentLayout: '',
  autoTMM: '',
  start: '',
  stopCondition: '',
  addToTopOfQueue: '',
  skipChecking: false,
  sequentialDownload: false,
  firstLastPiecePrio: false,
  forced: false,
  dlLimitKiB: '',
  upLimitKiB: '',
  shareLimits: { mode: 'global', ratio: '', seedingMinutes: '', inactiveMinutes: '', action: 'Default' },
}

// The same link twice is one torrent: sent twice, qBittorrent reports the second as failed.
export function parseLinks(text: string): string[] {
  return [...new Set(text.split('\n').map(link => link.trim()).filter(Boolean))]
}

const isAbsolutePath = (path: string) => /^([/\\]|[A-Za-z]:)/.test(path)

// Where qBittorrent puts a torrent added without a save path: its default folder, or the category's
// with automatic management or when category paths count in manual mode too. "" when it can't be
// told, as for a subcategory without a path of its own, which depends on the ones above it.
export function defaultSavePath(prefs: Record<string, unknown> | undefined, category: string, categoryPath: string | undefined, autoTMM: TriState): string {
  const base = typeof prefs?.save_path === 'string' ? prefs.save_path : ''
  return category && categoryPathsCount(prefs, autoTMM) ? inCategoryFolder(base, category, categoryPath) : base
}

// The same for its incomplete files, once they're to be kept apart. A category may keep its own in the
// save path, which doesn't count here.
export function defaultDownloadPath(prefs: Record<string, unknown> | undefined, category: string, options: TorrentCategory | undefined, autoTMM: TriState): string {
  const base = typeof prefs?.temp_path === 'string' ? prefs.temp_path : ''
  const own = options?.download_path ?? options?.downloadPath
  if (!category || !categoryPathsCount(prefs, autoTMM) || own === false) return base
  // Unlike a save path, also one of its own starts from the folder of the category above it.
  if (category.includes('/')) return typeof own === 'string' && isAbsolutePath(own) ? own : ''
  if (typeof own === 'string') return inCategoryFolder(base, category, own)
  return prefs?.temp_path_enabled === true ? inCategoryFolder(base, category, '') : base
}

const categoryPathsCount = (prefs: Record<string, unknown> | undefined, autoTMM: TriState) =>
  (autoTMM ? autoTMM === 'true' : prefs?.auto_tmm_enabled === true) || prefs?.use_category_paths_in_manual_mode === true

function inCategoryFolder(base: string, category: string, categoryPath: string | undefined): string {
  if (categoryPath && isAbsolutePath(categoryPath)) return categoryPath
  if (!base || (!categoryPath && category.includes('/'))) return ''
  const separator = base.includes('\\') ? '\\' : '/'
  return `${base.replace(/[/\\]+$/, '')}${separator}${categoryPath || category}`
}

// Whether qBittorrent will pick the folders itself: told to, or by its own default as long as no folder is given.
export function picksFolders({ autoTMM, savePath, useDownloadPath, downloadPath }: AddTorrentOptions, prefs: Record<string, unknown> | undefined): boolean {
  if (autoTMM) return autoTMM === 'true'
  return prefs?.auto_tmm_enabled === true && !savePath.trim() && !(useDownloadPath === 'true' && downloadPath.trim())
}

// Builds torrents/add's text fields. Returns a message instead when an option can't be used.
export function buildAddParams(options: AddTorrentOptions, links: string[], sourceCount: number): Record<string, string> | string {
  const params: Record<string, string> = {}
  if (links.length) params.urls = links.join('\n')
  if (options.category) params.category = options.category
  const tags = parseTags(options.tags)
  if (tags.length) params.tags = tags.join(',')
  // Under automatic management qBittorrent picks the folders itself and ignores these.
  const manual = options.autoTMM !== 'true'
  if (manual && options.savePath.trim()) params.savepath = options.savePath.trim()
  if (manual && options.useDownloadPath) params.useDownloadPath = options.useDownloadPath
  if (manual && options.useDownloadPath === 'true' && options.downloadPath.trim()) params.downloadPath = options.downloadPath.trim()
  if (options.rename.trim()) {
    if (sourceCount !== 1) return t('A new name only works when adding one torrent')
    params.rename = options.rename.trim()
  }
  if (options.contentLayout) params.contentLayout = options.contentLayout
  if (options.autoTMM) params.autoTMM = options.autoTMM
  if (options.start) params.stopped = options.start === 'true' ? 'false' : 'true'
  if (options.start !== 'false' && options.stopCondition) params.stopCondition = options.stopCondition
  if (options.addToTopOfQueue) params.addToTopOfQueue = options.addToTopOfQueue
  // Web API 2.16.0 renamed skip_checking to seedMode. Each version ignores the name it doesn't know.
  if (options.skipChecking) {
    params.skip_checking = 'true'
    params.seedMode = 'true'
  }
  if (options.sequentialDownload) params.sequentialDownload = 'true'
  if (options.firstLastPiecePrio) params.firstLastPiecePrio = 'true'
  if (options.forced) params.forced = 'true'

  for (const [field, key] of [['dlLimitKiB', 'dlLimit'], ['upLimitKiB', 'upLimit']] as const) {
    const text = options[field].trim()
    if (!text) continue
    const kib = Number(text)
    if (!Number.isFinite(kib) || kib < 0) return t('Speed limits must be 0 or higher')
    // qBittorrent takes bytes per second, and 0 or less means no limit.
    params[key] = kib > 0 ? String(fromKiB(kib)) : String(NO_LIMIT)
  }

  if (options.shareLimits.mode !== 'global') {
    const limits = parseShareLimits(options.shareLimits)
    if (!limits) return t('Check the seeding limits: use 0 or higher, with whole minutes')
    params.ratioLimit = String(limits.ratioLimit)
    params.seedingTimeLimit = String(limits.seedingTimeLimit)
    params.inactiveSeedingTimeLimit = String(limits.inactiveSeedingTimeLimit)
    params.shareLimitAction = limits.shareLimitAction
  }
  return params
}

export interface AddTorrentResult {
  success_count?: number
  failure_count?: number
  pending_count?: number
}

// qBittorrent 5.2 reports counts, and older versions answer "Ok." or "Fails.".
// `added` is there only when all of them were added and nothing else needs saying.
export function describeAddResult(result: unknown, sourceCount: number): { ok: boolean; message: string; added?: number } {
  if (typeof result === 'string') {
    const ok = result.trim() !== 'Fails.'
    return ok ? { ok, message: sourceCount === 1 ? t('Torrent added') : t('Torrents added'), added: sourceCount } : { ok, message: t('qBittorrent couldn\'t add them') }
  }
  const { success_count: added = 0, failure_count: failed = 0, pending_count: pending = 0 } = (result ?? {}) as AddTorrentResult
  const parts: string[] = []
  if (added) parts.push(t('{count} added', { count: added }))
  if (pending) parts.push(t('{pending} still downloading the .torrent file', { pending }))
  if (failed) parts.push(t('{count} failed', { count: failed }))
  if (!parts.length) return { ok: true, message: t('Sent to qBittorrent') }
  const message = parts.join(', ')
  return added && parts.length === 1 ? { ok: true, message, added } : { ok: failed === 0, message }
}

interface MetadataFile {
  path: string
  length: number
  // 0 for a file whose name qBittorrent is set to leave out (Web API 2.16, and only when some are).
  priority?: number
}

export interface TorrentMetadata {
  // The torrent's ID in qBittorrent. A .torrent file read this way is added by it.
  hash?: string
  name: string
  size: number
  files: MetadataFile[]
}

// torrents/fetchMetadata answers with only the hash until qBittorrent has the file list.
export function readMetadata(body: unknown): TorrentMetadata | null {
  const info = (body as { info?: { name?: string; length?: number; files?: MetadataFile[] } } | null)?.info
  if (!info || !Array.isArray(info.files)) return null
  return { name: info.name ?? '', size: info.length ?? 0, files: info.files }
}

// What qBittorrent does with each file when no choice is sent.
export const defaultPriorities = (files: MetadataFile[]): number[] => files.map(file => file.priority ?? 1)

// Bytes of the files whose priority is above 0.
export function selectedSize(files: { length: number }[], priorities: number[]): number {
  return files.reduce((sum, file, i) => sum + (priorities[i] > 0 ? file.length : 0), 0)
}


const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

// A magnet link's info hash, in hex: v1 from its hex or base32 btih, or for a v2-only torrent the
// first 40 digits of its btmh, which qBittorrent knows it by. Null for anything else. As qBittorrent
// reads them, a hash can be percent-encoded (xt=urn%3Abtih%3A...) or numbered (xt.1=...).
export function magnetHash(link: string): string | null {
  const [scheme, ...rest] = link.trim().split('?')
  if (!/^magnet:$/i.test(scheme)) return null
  const topics = [...new URLSearchParams(rest.join('?'))].filter(([name]) => /^xt(\.\d+)?$/i.test(name)).map(([, topic]) => topic)
  const find = (pattern: RegExp) => topics.map(topic => pattern.exec(topic)?.[1]).find(Boolean)
  const value = find(/^urn:btih:([0-9a-f]{40}|[a-z2-7]{32})$/i)?.toUpperCase()
  if (!value) return find(/^urn:btmh:1220([0-9a-f]{40})[0-9a-f]{24}$/i)?.toLowerCase() ?? null
  if (value.length === 40) return value.toLowerCase()
  let bits = ''
  for (const char of value) bits += BASE32.indexOf(char).toString(2).padStart(5, '0')
  return bits.match(/.{4}/g)!.map(nibble => parseInt(nibble, 2).toString(16)).join('')
}
