import type {
  Cookie,
  LogEntry,
  PeerLogEntry,
  RSSRule,
  SearchResult,
  TorrentCategory,
  TorrentCreatorTask,
  TorrentFile,
  TorrentPeers,
  Torrent,
  TorrentTracker,
  WebSeed,
} from '@/types'
import { withPredictions } from '@/lib/predictedChanges'
import type { MainDataUpdate } from './mainData'
import { readRSSTree, type RawRSSTree } from './rss'
import { shareLimitParams, type ShareLimits } from './shareLimits'
import { categoryParams, type CategoryExtras } from './categoryOptions'
import { encodeUrls, listedSeed } from './trackers'
import { applyPeersUpdate, type PeersUpdate } from './peersSync'
import { demoClient } from './demoClient'
import { t } from '@/i18n'

// Relative, so the app also works when qBittorrent sits under a sub-path behind a reverse proxy.
const API_ROOT = 'api/v2'

export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

// True when `error` is qBittorrent answering with this HTTP status, such as 404 for an
// endpoint an older version doesn't have.
export function hasStatus(error: unknown, status: number): boolean {
  return error instanceof ApiError && error.status === status
}

// What qBittorrent says about a refusal. A proxy in front of it answers with a web page, which says
// nothing worth showing.
const isWebPage = (text: string) => /^\s*<(!doctype html|html)/i.test(text)

function refusal(status: number, text: string): ApiError {
  const reason = text.trim()
  return new ApiError(status, reason && !reason.startsWith('<') ? reason : t('qBittorrent answered with status {status}', { status }))
}

type Params = Record<string, string | number | boolean | undefined>

function encode(params: Params): URLSearchParams {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) search.append(key, String(value))
  }
  return search
}

// qBittorrent takes several hashes, URLs, or names in one field, separated by |.
const many = (values: string[]) => values.join('|')

// Links rather than calls, so the browser saves the file itself.
export const getTorrentExportUrl = (hash: string) => `${API_ROOT}/torrents/export?${encode({ hash })}`
export const getCreatedTorrentUrl = (taskID: string) => `${API_ROOT}/torrentcreator/torrentFile?${encode({ taskID })}`

export type QueueMove = 'top' | 'up' | 'down' | 'bottom'
const QUEUE_ACTIONS: Record<QueueMove, string> = { top: 'topPrio', up: 'increasePrio', down: 'decreasePrio', bottom: 'bottomPrio' }

export interface SearchPlugin {
  name: string
  fullName?: string
  version: string
  enabled: boolean
  // The categories it can search in, besides all.
  supportedCategories?: { id: string; name: string }[]
}

export interface SearchJob {
  id: number
  status: string
  total: number
  // Web API 2.16.1 and newer.
  pattern?: string
  category?: string
}

export interface LogLevels {
  normal: boolean
  info: boolean
  warning: boolean
  critical: boolean
}

// WebKit can send an empty request for a file picked from Files or dropped on the page.
// Read the bytes into a new Blob first (https://bugs.webkit.org/show_bug.cgi?id=319985).
async function appendTorrents(form: FormData, files: File[]) {
  // Bound the copies to qBittorrent's 64 MiB request limit.
  let remaining = 64 * 1024 * 1024
  // qBittorrent files them by name, up to a semicolon, so of two download.torrent only the last was added.
  const names = new Set<string>()
  for (const file of files) {
    const type = 'application/x-bittorrent'
    const content = file.size <= remaining
      ? new Blob([await file.arrayBuffer()], { type })
      : file.slice(0, file.size, type)
    remaining -= file.size
    const plain = file.name.replace(/;/g, '_')
    let name = plain
    for (let copy = 2; names.has(name); copy++) name = `${copy}-${plain}`
    names.add(name)
    form.append('torrents', content, name)
  }
}

// The browser keeps qBittorrent's session in an HttpOnly cookie, so the app never stores a password.
class QbitClient {
  private sessionEnded: (() => void) | null = null

  // Called when qBittorrent turns a request away because the session is gone.
  onUnauthorized(handler: (() => void) | null): void {
    this.sessionEnded = handler
  }

  private async send<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await fetch(`${API_ROOT}/${path}`, { credentials: 'same-origin', ...init })
    const text = await response.text()
    // qBittorrent also answers 403 to refusals such as "Cannot write to directory", so a 403 ends
    // the session only when the session itself is gone.
    if (response.status === 401 || (response.status === 403 && await this.signedOut())) {
      this.sessionEnded?.()
      throw new ApiError(response.status, t('Your session has ended. Sign in again.'))
    }
    // A web page instead of an answer is a proxy's, such as its own login, and nothing was done.
    if (!response.ok || isWebPage(text)) throw refusal(response.status, text)
    if (!text) return undefined as T
    try {
      return JSON.parse(text) as T
    } catch {
      return text as T
    }
  }

  private get<T>(path: string, params?: Params): Promise<T> {
    return this.send<T>(params ? `${path}?${encode(params)}` : path)
  }

  private post<T = void>(path: string, params: Params = {}): Promise<T> {
    return this.send<T>(path, { method: 'POST', body: encode(params) })
  }

  private upload<T>(path: string, form: FormData): Promise<T> {
    return this.send<T>(path, { method: 'POST', body: form })
  }

  // --- Session ---

  // Any authenticated request works as a check. app/version is the cheapest.
  async checkSession(): Promise<boolean> {
    try {
      const response = await fetch(`${API_ROOT}/app/version`, { credentials: 'same-origin' })
      return response.ok
    } catch {
      return false
    }
  }

  // Data a web UI keeps in qBittorrent (5.2 and newer): null when it can't, or not signed in. Asked
  // before it's known whether there is a session, so a refusal here ends nothing.
  async loadClientData(keys: string[]): Promise<Record<string, unknown> | null> {
    try {
      const response = await fetch(`${API_ROOT}/clientdata/load?${encode({ keys: JSON.stringify(keys) })}`, { credentials: 'same-origin' })
      const data: unknown = response.ok ? await response.json() : null
      return data && typeof data === 'object' ? data as Record<string, unknown> : null
    } catch {
      return null
    }
  }
  async storeClientData(data: Record<string, unknown>): Promise<boolean> {
    try {
      const body = encode({ data: JSON.stringify(data) })
      // Sent even as the page closes, which browsers allow for up to 64 KB.
      const response = await fetch(`${API_ROOT}/clientdata/store`, { method: 'POST', credentials: 'same-origin', body, keepalive: body.toString().length < 60_000 })
      return response.ok
    } catch {
      return false
    }
  }

  // Whether qBittorrent refuses that too. No answer at all, as when it can't be reached, isn't one.
  private async signedOut(): Promise<boolean> {
    try {
      const { status } = await fetch(`${API_ROOT}/app/version`, { credentials: 'same-origin' })
      return status === 401 || status === 403
    } catch {
      return false
    }
  }

  // qBittorrent 5.2 answers a good login with 204 and no body. Older versions answer 200 with
  // "Ok." or "Fails.". Anything but a refused password is an error of its own, such as an address
  // banned after too many tries, which the right password doesn't help.
  async login(username: string, password: string): Promise<boolean> {
    const response = await fetch(`${API_ROOT}/auth/login`, { method: 'POST', credentials: 'same-origin', body: encode({ username, password }) })
    if (response.status === 204) return true
    const text = await response.text()
    if (response.ok ? isWebPage(text) : response.status !== 401) throw refusal(response.status, text)
    return response.ok && text.trim() === 'Ok.'
  }

  // Fails when qBittorrent didn't get it, as the browser then still holds the session. Turned away
  // because there is none any more is as good.
  async logout(): Promise<void> {
    const response = await fetch(`${API_ROOT}/auth/logout`, { method: 'POST', credentials: 'same-origin' })
    const text = await response.text()
    if (response.ok ? isWebPage(text) : response.status !== 401 && response.status !== 403) throw refusal(response.status, text)
  }

  // --- Application ---

  getAppVersion = () => this.get<string>('app/version')
  // A two-part version like "2.8" parses as a number, so it's turned back into text.
  getWebApiVersion = async () => String(await this.get<string | number>('app/webapiVersion'))
  getBuildInfo = () => this.get<Record<string, string | number>>('app/buildInfo')
  getProcessInfo = () => this.get<{ launch_time?: number }>('app/processInfo')
  shutdown = () => this.post('app/shutdown')
  getPreferences = () => this.get<Record<string, unknown>>('app/preferences')
  setPreferences = (changes: Record<string, unknown>) => this.post('app/setPreferences', { json: JSON.stringify(changes) })
  // Full paths of the folders, or of everything, inside a folder on qBittorrent's machine.
  getDirectoryContent = (dirPath: string, mode: 'dirs' | 'all') => this.get<string[]>('app/getDirectoryContent', { dirPath, mode })
  // Web API 2.15.2 and newer: bytes free on the drive holding `path`.
  getFreeSpaceAtPath = async (path: string) => Number(await this.get<number | string>('app/getFreeSpaceAtPath', { path }))
  getCookies = () => this.get<Cookie[]>('app/cookies')
  // A cookie that lasts until qBittorrent closes is listed with -1 (or 0) for its date. Sent back like
  // that it would count as expired and no longer be used, so it goes without one.
  setCookies = (cookies: Cookie[]) => this.post('app/setCookies', {
    cookies: JSON.stringify(cookies.map(({ expirationDate, ...cookie }) => (expirationDate > 0 ? { ...cookie, expirationDate } : cookie))),
  })
  rotateApiKey = async () => (await this.post<{ apiKey?: string }>('app/rotateAPIKey'))?.apiKey ?? ''
  deleteApiKey = () => this.post('app/deleteAPIKey')
  getNetworkInterfaces = () => this.get<{ name: string; value: string }[]>('app/networkInterfaceList')
  getInterfaceAddresses = (iface: string) => this.get<string[]>('app/networkInterfaceAddressList', { iface })
  sendTestEmail = () => this.post('app/sendTestEmail')

  // --- Transfers ---

  getMainData = (rid: number) => this.get<MainDataUpdate>('sync/maindata', { rid })
  toggleSpeedLimitsMode = () => this.post('transfer/toggleSpeedLimitsMode')
  // The global limits in bytes per second, 0 for none. While the alternative limits are on, these set those.
  setGlobalDownloadLimit = (limit: number) => this.post('transfer/setDownloadLimit', { limit })
  setGlobalUploadLimit = (limit: number) => this.post('transfer/setUploadLimit', { limit })
  // Web API 2.16.2 and newer. Stops every transfer but keeps each torrent's own state.
  pauseSession = () => this.post('transfer/pauseSession')
  resumeSession = () => this.post('transfer/resumeSession')
  // Bans apply to every torrent, not only the one the peer came from.
  banPeers = (peers: string[]) => this.post('transfer/banPeers', { peers: many(peers) })

  // --- Torrents ---

  // `params` comes from buildAddParams. Links and files can go together.
  async addTorrents(params: Record<string, string>, files: File[], filePriorities?: number[]): Promise<unknown> {
    const form = new FormData()
    for (const [key, value] of Object.entries(params)) form.append(key, value)
    if (files.length) await appendTorrents(form, files)
    if (filePriorities?.length) form.append('filePriorities', filePriorities.join(','))
    return this.upload('torrents/add', form)
  }

  // A search plugin can download the .torrent itself, for sites that need its login.
  addTorrentUrl = (url: string, options: { savePath?: string; category?: string; downloader?: string } = {}) =>
    this.addTorrents(Object.fromEntries(Object.entries({ urls: url, savepath: options.savePath, category: options.category, downloader: options.downloader }).filter(([, value]) => value)) as Record<string, string>, [])

  // Every torrent with all its fields, for finding the update download by name and folder.
  getTorrentsInfo = () => this.get<Torrent[]>('torrents/info')

  // Reads .torrent files without adding them. qBittorrent keeps the result, so they can then be added by hash.
  async parseMetadata(files: File[]): Promise<unknown[]> {
    const form = new FormData()
    if (files.length) await appendTorrents(form, files)
    return this.upload('torrents/parseMetadata', form)
  }

  // Asks for a link's file list, the link as metadataLink gives it. qBittorrent answers with only the hash until it has the metadata.
  fetchMetadata = (source: string) => this.post<unknown>('torrents/fetchMetadata', { source })
  // Stops qBittorrent looking for a magnet link's file list (Web API 2.17). It percent-decodes the link, unlike the two around it.
  cancelFetchMetadata = (source: string) => this.post('torrents/cancelFetchMetadata', { source: encodeUrls([source]) })
  // A torrent's .torrent file, for packing several into one.
  async exportTorrent(hash: string): Promise<Blob> {
    const response = await fetch(getTorrentExportUrl(hash), { credentials: 'same-origin' })
    if (!response.ok) throw refusal(response.status, await response.text())
    return response.blob()
  }
  // The .torrent file of a magnet link whose file list qBittorrent has fetched.
  async saveMetadata(source: string): Promise<Blob> {
    const response = await fetch(`${API_ROOT}/torrents/saveMetadata`, { method: 'POST', credentials: 'same-origin', body: encode({ source }) })
    if (!response.ok) throw refusal(response.status, await response.text())
    return response.blob()
  }

  pauseTorrents = (hashes: string[]) => this.post('torrents/stop', { hashes: many(hashes) })
  resumeTorrents = (hashes: string[]) => this.post('torrents/start', { hashes: many(hashes) })
  deleteTorrents = (hashes: string[], deleteFiles = false) => this.post('torrents/delete', { hashes: many(hashes), deleteFiles })
  recheckTorrents = (hashes: string[]) => this.post('torrents/recheck', { hashes: many(hashes) })
  reannounceTorrents = (hashes: string[]) => this.post('torrents/reannounce', { hashes: many(hashes) })
  moveInQueue = (hashes: string[], move: QueueMove) => this.post(`torrents/${QUEUE_ACTIONS[move]}`, { hashes: many(hashes) })
  setForceStart = (hashes: string[], value: boolean) => this.post('torrents/setForceStart', { hashes: many(hashes), value })
  toggleSequentialDownload = (hashes: string[]) => this.post('torrents/toggleSequentialDownload', { hashes: many(hashes) })
  toggleFirstLastPiecePrio = (hashes: string[]) => this.post('torrents/toggleFirstLastPiecePrio', { hashes: many(hashes) })
  setSuperSeeding = (hashes: string[], value: boolean) => this.post('torrents/setSuperSeeding', { hashes: many(hashes), value })
  setAutoManagement = (hashes: string[], enable: boolean) => this.post('torrents/setAutoManagement', { hashes: many(hashes), enable })
  setLocation = (hashes: string[], location: string) => this.post('torrents/setLocation', { hashes: many(hashes), location })
  // A blank path stops keeping incomplete files in a separate folder.
  setDownloadPath = (hashes: string[], path: string) => this.post('torrents/setDownloadPath', { id: many(hashes), path })
  setComment = (hashes: string[], comment: string) => this.post('torrents/setComment', { hashes: many(hashes), comment })
  renameTorrent = (hash: string, name: string) => this.post('torrents/rename', { hash, name })
  // Limits are bytes per second. 0 or less removes the limit.
  setDownloadLimit = (hashes: string[], limit: number) => this.post('torrents/setDownloadLimit', { hashes: many(hashes), limit })
  setUploadLimit = (hashes: string[], limit: number) => this.post('torrents/setUploadLimit', { hashes: many(hashes), limit })

  setShareLimits = (hashes: string[], limits: ShareLimits) => this.post('torrents/setShareLimits', { hashes: many(hashes), ...shareLimitParams(limits) })

  // --- One torrent's contents ---

  getTorrentFiles = (hash: string) => this.get<TorrentFile[]>('torrents/files', { hash })
  // `id` is one file index or several joined with |.
  setFilePriority = (hash: string, id: string, priority: number) => this.post('torrents/filePrio', { hash, id, priority })
  renameFile = (hash: string, oldPath: string, newPath: string) => this.post('torrents/renameFile', { hash, oldPath, newPath })
  renameFolder = (hash: string, oldPath: string, newPath: string) => this.post('torrents/renameFolder', { hash, oldPath, newPath })
  getPieceStates = (hash: string) => this.get<number[]>('torrents/pieceStates', { hash })
  // How many connected peers have each piece. -1 means unknown.
  getPieceAvailability = (hash: string) => this.get<number[]>('torrents/pieceAvailability', { hash })
  getSSLParameters = (hash: string) => this.get<{ ssl_certificate?: string; ssl_private_key?: string; ssl_dh_params?: string }>('torrents/SSLParameters', { hash })
  setSSLParameters = (hash: string, certificate: string, privateKey: string, dhParams: string) =>
    this.post('torrents/setSSLParameters', { hash, ssl_certificate: certificate, ssl_private_key: privateKey, ssl_dh_params: dhParams })

  // --- Trackers, peers, and web seeds ---

  getTorrentTrackers = (hash: string) => this.get<TorrentTracker[]>('torrents/trackers', { hash })
  // One URL per line. A blank line starts a new tier.
  addTrackers = (hash: string, urls: string) => this.post('torrents/addTrackers', { hash, urls })
  // qBittorrent 5.2 calls the old URL `url`, earlier versions `origUrl`, so both are sent.
  editTracker = (hash: string, url: string, newUrl: string) => this.post('torrents/editTracker', { hash, url, origUrl: url, newUrl })
  removeTrackers = (hash: string, urls: string[]) => this.post('torrents/removeTrackers', { hash, urls: encodeUrls(urls) })

  // With the list from the last refresh, qBittorrent sends only what changed since.
  // It remembers one torrent's list only, and counts from 1 for each, so after another torrent it
  // would tell the changes from that one's: then all of them are asked for.
  private peersOf = ''
  async getTorrentPeers(hash: string, previous?: TorrentPeers): Promise<TorrentPeers> {
    const known = this.peersOf === hash ? previous : undefined
    this.peersOf = hash
    return applyPeersUpdate(known, await this.get<PeersUpdate>('sync/torrentPeers', { hash, rid: known?.rid ?? 0 }))
  }

  addPeers = (hashes: string[], peers: string[]) =>
    this.post<Record<string, { added: number; failed: number }>>('torrents/addPeers', { hashes: many(hashes), peers: many(peers) })

  getWebSeeds = (hash: string) => this.get<WebSeed[]>('torrents/webseeds', { hash })
  // qBittorrent percent-decodes these too, so a %20 sent as it is would arrive as a space and be refused.
  addWebSeeds = (hash: string, urls: string[]) => this.post('torrents/addWebSeeds', { hash, urls: encodeUrls(urls.map(listedSeed)) })
  editWebSeed = (hash: string, origUrl: string, newUrl: string) => this.post('torrents/editWebSeed', { hash, origUrl: encodeUrls([listedSeed(origUrl)]), newUrl: encodeUrls([listedSeed(newUrl)]) })
  removeWebSeeds = (hash: string, urls: string[]) => this.post('torrents/removeWebSeeds', { hash, urls: encodeUrls(urls.map(listedSeed)) })

  // --- Categories and tags ---

  getCategories = () => this.get<Record<string, TorrentCategory>>('torrents/categories')
  createCategory = (category: string, savePath: string, extras?: CategoryExtras) => this.post('torrents/createCategory', { category, savePath, ...(extras && categoryParams(extras)) })
  editCategory = (category: string, savePath: string, extras?: CategoryExtras) => this.post('torrents/editCategory', { category, savePath, ...(extras && categoryParams(extras)) })
  removeCategories = (categories: string[]) => this.post('torrents/removeCategories', { categories: categories.join('\n') })
  setCategory = (hashes: string[], category: string) => this.post('torrents/setCategory', { hashes: many(hashes), category })
  getTags = () => this.get<string[]>('torrents/tags')
  createTags = (tags: string[]) => this.post('torrents/createTags', { tags: tags.join(',') })
  deleteTags = (tags: string[]) => this.post('torrents/deleteTags', { tags: tags.join(',') })
  addTags = (hashes: string[], tags: string[]) => this.post('torrents/addTags', { hashes: many(hashes), tags: tags.join(',') })
  removeTags = (hashes: string[], tags: string[]) => this.post('torrents/removeTags', { hashes: many(hashes), tags: tags.join(',') })

  // --- Torrent creator (qBittorrent 5.0 and newer) ---

  createTorrent = async (params: Record<string, string>) => (await this.post<{ taskID?: string }>('torrentcreator/addTask', params))?.taskID ?? ''
  getTorrentCreatorTasks = () => this.get<TorrentCreatorTask[]>('torrentcreator/status')
  deleteTorrentCreatorTask = (taskID: string) => this.post('torrentcreator/deleteTask', { taskID })

  // --- RSS ---

  // qBittorrent returns the whole feed tree, articles included, in one answer.
  getRSS = async () => readRSSTree(await this.get<RawRSSTree>('rss/items', { withData: true }))

  // Folders use backslashes in qBittorrent. A new feed is named after its URL.
  addRSSFeed(url: string, folder = ''): Promise<void> {
    const name = url.replaceAll('\\', '/')
    return this.post('rss/addFeed', { url, path: folder ? `${folder}\\${name}` : name })
  }

  addRSSFolder = (path: string) => this.post('rss/addFolder', { path })
  removeRSSFeed = (path: string) => this.post('rss/removeItem', { path })
  // Moving an item within its own folder renames it.
  moveRSSItem = (itemPath: string, destPath: string) => this.post('rss/moveItem', { itemPath, destPath })
  refreshRSSItem = (itemPath: string) => this.post('rss/refreshItem', { itemPath })
  setRSSFeedURL = (path: string, url: string) => this.post('rss/setFeedURL', { path, url })
  // 0 uses qBittorrent's global refresh interval.
  setRSSFeedRefreshInterval = (path: string, seconds: number) => this.post('rss/setFeedRefreshInterval', { path, refreshInterval: seconds })
  // Without an article id, marks the whole feed or folder.
  markAsRead = (itemPath: string, articleId?: string) => this.post('rss/markAsRead', { itemPath, articleId })
  getRSSRules = () => this.get<Record<string, RSSRule>>('rss/rules')
  setRSSRule = (name: string, rule: RSSRule) => this.post('rss/setRule', { ruleName: name, ruleDef: JSON.stringify(rule) })
  renameRSSRule = (ruleName: string, newRuleName: string) => this.post('rss/renameRule', { ruleName, newRuleName })
  removeRSSRule = (name: string) => this.post('rss/removeRule', { ruleName: name })
  // The article titles each feed would download, by feed name.
  getRSSMatchingArticles = (ruleName: string) => this.get<Record<string, string[]>>('rss/matchingArticles', { ruleName })

  // --- Search ---

  startSearch = (pattern: string, plugins = 'enabled', category = 'all') => this.post<{ id: number }>('search/start', { pattern, plugins, category })
  stopSearch = (id: number) => this.post('search/stop', { id })
  // One that's gone already (deleted twice, or elsewhere) is as good as deleted.
  deleteSearch = (id: number) => this.post('search/delete', { id }).catch((error: unknown) => { if (!hasStatus(error, 404)) throw error })
  getSearchStatus = () => this.get<SearchJob[]>('search/status')
  getSearchResults = (id: number) => this.get<{ results: SearchResult[]; status: string }>('search/results', { id })
  // Lets the plugin download the .torrent itself, for sites that need its login.
  downloadSearchTorrent = (torrentUrl: string, pluginName: string) => this.post('search/downloadTorrent', { torrentUrl, pluginName })
  searchPlugins = () => this.get<SearchPlugin[]>('search/plugins')
  installSearchPlugin = (sources: string[]) => this.post('search/installPlugin', { sources: many(sources) })
  uninstallSearchPlugin = (names: string[]) => this.post('search/uninstallPlugin', { names: many(names) })
  enableSearchPlugin = (names: string[], enable: boolean) => this.post('search/enablePlugin', { names: many(names), enable })
  updateSearchPlugins = () => this.post('search/updatePlugins')

  // --- Logs ---

  getLogs = (levels: LogLevels, lastKnownId = -1) => this.get<LogEntry[]>('log/main', { ...levels, last_known_id: lastKnownId })
  getPeerLog = (lastKnownId = -1) => this.get<PeerLogEntry[]>('log/peers', { last_known_id: lastKnownId })
}

// Everything the app calls. The demo implements the same thing without a server.
export type ApiClient = Omit<QbitClient, never>

// Torrent actions show on the list at once (see predictedChanges).
export const qbitClient: ApiClient = withPredictions(__DEMO__ ? demoClient : new QbitClient())

