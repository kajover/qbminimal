import type {
  Cookie,
  LogEntry,
  PeerLogEntry,
  RSSFeed,
  RSSItem,
  RSSRule,
  SearchResult,
  Torrent,
  TorrentCategory,
  TorrentCreatorTask,
  TorrentFile,
  TorrentPeers,
  TorrentTracker,
  WebSeed,
} from '@/types'
import { parseTags } from './torrentFilters'
import type { ApiClient, LogLevels, QueueMove, SearchJob, SearchPlugin } from './api'
import { isApiAtLeast } from './apiVersion'
import { categoryParams, type CategoryExtras } from './categoryOptions'
import { currentLanguage, qbittorrentLocale } from '@/i18n'
import type { MainDataUpdate, ServerState } from './mainData'
import { STAND_INS } from './incognito'
import type { PrefDef } from './preferences'
import type { ShareLimits } from './shareLimits'

// A pretend qBittorrent that lives in memory, for trying the app without a server
// (npm run demo). Actions change its state, and speeds drift a little on every refresh.

// As the newest qBittorrent unless told otherwise, so every feature shows; VITE_DEMO_WEB_API
// picks an older version to try what the app does there.
const DEMO_WEB_API: string = import.meta.env.VITE_DEMO_WEB_API || '2.17.0'
const DEMO_QBITTORRENT = isApiAtLeast(DEMO_WEB_API, [2, 16, 0]) ? 'v5.3.0' : 'v5.2.3'
const DEMO_SESSION_KEY = 'qbminimal.demoSession'
const NOW = Math.floor(Date.now() / 1000)

// Everyday log lines, enough that the Logs page scrolls.
// qBittorrent's own log messages, with %1, %2 for the parts it fills in. Like qBittorrent, the demo
// writes each one in the language set when it's logged (see logText), so a change of language
// shows in the entries that follow while the earlier ones stay as they were.
type LogLine = [template: string, ...values: string[]]
const DEMO_LOG_LINES: LogLine[] = ([
  ['UPnP/NAT-PMP support: ON'], ['Peer ID: "%1"', '-qB5230-'], ['Anonymous mode: %1', 'OFF'], ['Encryption support: %1', 'ON'],
  ['Detected external IP. IP: "%1"', '203.0.113.7'], ['Peer Exchange (PeX) support: %1', 'ON'], ['Local Peer Discovery support: %1', 'ON'],
  ['Distributed Hash Table (DHT) support: %1', 'ON'], ['Removed tracker from torrent. Torrent: "%1". Tracker: "%2"', 'Sintel.2010.1080p.mkv', 'udp://tracker.example.org:6969/announce'],
  ['Added new torrent. Torrent: "%1"', 'Fedora-Workstation-Live-43.iso'], ['Torrent download finished. Torrent: "%1"', 'debian-13.1.0-amd64-netinst.iso'],
  ['Moved torrent successfully. Torrent: "%1". Destination: "%2"', 'Sintel.2010.1080p.mkv', '/downloads/movies'],
  ['Restored torrent. Torrent: "%1"', 'debian-13.1.0-amd64-netinst.iso'], ['Detected external IP. IP: "%1"', '203.0.113.7'],
] as LogLine[]).flatMap((line, i, list) => [line, list[(i + 5) % list.length], list[(i + 9) % list.length]])

// A message in qBittorrent's language for that moment: its translations of these few messages,
// loaded once a language other than English is set. Words it fills in (ON, OFF) are translated too.
type LogTexts = Record<string, Record<string, string>>
function logText(texts: LogTexts | null, locale: string, [template, ...values]: LogLine): string {
  const own = texts?.[locale] ?? {}
  return (own[template] ?? template).replace(/%(\d)/g, (whole, n: string) => {
    const value = values[Number(n) - 1]
    return value === undefined ? whole : own[value] ?? value
  })
}
const GiB = 1024 ** 3
const MiB = 1024 ** 2

interface DemoTorrent {
  name: string
  // Its name before it was renamed: the hash comes from it, and a rename doesn't change a hash.
  firstName?: string
  size: number
  progress: number
  // Bytes per second while running.
  down: number
  up: number
  category: string
  tags: string
  // Where it was saved, when not the category's folder.
  savePath?: string
  tracker: string
  addedDaysAgo: number
  ratio: number
  stopped?: boolean
  comment?: string
  // The on/off options, which the demo keeps so menus and the details show them changing.
  options?: Partial<Record<'seq_dl' | 'f_l_piece_prio' | 'super_seeding' | 'force_start' | 'auto_tmm', boolean>>
  // A problem its tracker reports, to show the sidebar's tracker problems.
  trackerIssue?: 'error' | 'unregistered' | 'warning' | 'down'
  // A magnet link's torrent has no size and no files until this time (ms), as it gets them from peers.
  metadataAt?: number
  // Its own seeding limits once set, so a scheduled delete shows its clock. Nothing is removed.
  limits?: ShareLimits
}

const SEED: DemoTorrent[] = [
  { name: 'debian-13.1.0-amd64-netinst.iso', size: 754 * MiB, progress: 1, down: 0, up: 412_000, category: 'Linux', tags: 'iso, stable', tracker: 'http://bttracker.debian.org:6969/announce', addedDaysAgo: 12, ratio: 3.41 },
  { name: 'Fedora-Workstation-Live-43.iso', size: 2.3 * GiB, progress: 0.62, down: 2_400_000, up: 180_000, category: 'Linux', tags: 'iso', tracker: 'http://torrent.fedoraproject.org:6969/announce', addedDaysAgo: 0.2, ratio: 0.18 },
  { name: 'Sintel.2010.1080p.mkv', size: 1.1 * GiB, progress: 0.27, down: 1_150_000, up: 64_000, category: 'Movies', tags: 'open-movie', tracker: 'udp://tracker.opentrackr.org:1337/announce', addedDaysAgo: 1, ratio: 0.05, trackerIssue: 'warning' },
  { name: 'Cosmos.Laundromat.2015.First.Cycle.2160p.UHD.HDR.10bit.DTS-HD.MA.5.1.x265-OpenMovieProject.mkv', size: 8.4 * GiB, progress: 0.84, down: 3_100_000, up: 96_000, category: 'Movies', tags: 'open-movie', tracker: 'udp://tracker.opentrackr.org:1337/announce', addedDaysAgo: 0.5, ratio: 0.31 },
  { name: 'linuxmint-22.2-cinnamon-64bit-edge-with-extra-drivers-and-codecs-full-offline-installer.iso', size: 3.2 * GiB, progress: 1, down: 0, up: 240_000, category: 'Linux', tags: 'iso', tracker: 'https://torrents.linuxmint.com/announce.php', addedDaysAgo: 8, ratio: 2.05 },
  { name: 'ubuntu-25.10-desktop-amd64.iso', size: 5.7 * GiB, progress: 1, down: 0, up: 0, category: 'Linux', tags: 'iso', tracker: 'https://torrent.ubuntu.com/announce', addedDaysAgo: 30, ratio: 1.12, stopped: true, trackerIssue: 'unregistered' },
  { name: 'archlinux-2026.11.01-x86_64.iso', size: 1.4 * GiB, progress: 1, down: 0, up: 890_000, category: 'Linux', tags: '', tracker: 'udp://tracker.archlinux.org:6969/announce', addedDaysAgo: 5, ratio: 7.9, trackerIssue: 'down' },
  { name: 'Big Buck Bunny (2008) [4K]', size: 680 * MiB, progress: 0, down: 0, up: 0, category: 'Movies', tags: 'open-movie', tracker: 'udp://tracker.opentrackr.org:1337/announce', addedDaysAgo: 0.01, ratio: 0, stopped: true },
]

// `?files=5000` gives every torrent that many files, to try long file lists.
function manyFiles(root: string) {
  const asked = Number(new URLSearchParams(globalThis.location?.search ?? '').get('files'))
  return Array.from({ length: Math.min(Math.max(Math.floor(asked) || 0, 0), 100_000) }, (_, i) => {
    const part = `Part ${String(Math.floor(i / 100) + 1).padStart(3, '0')}`
    const name = i % 9 === 0 ? `A.Long.File.Name.That.Wraps.On.A.Phone.With.Many.Words.In.It.${i + 1}.1080p.WEB.x264.mkv` : `file ${i + 1}.txt`
    return { path: `${root}/${part}/${name}`, length: (i % 50 + 1) * MiB }
  })
}

// 200 torrents, so the demo shows the lists as they look in real use: the seed torrents, more like
// them under incognito mode's believable names and sizes, and past those numbered copies. The
// address can ask for another number (?torrents=40), down to just the seed torrents.
const DEMO_COUNT = (() => {
  const asked = new URLSearchParams(globalThis.location?.search ?? '').get('torrents')
  const wanted = asked === null ? 200 : Number(asked)
  return Number.isFinite(wanted) ? Math.min(Math.max(wanted, SEED.length), 2000) : 200
})()

// The extra torrents were added before the hand-made ones, a few hours apart, so the default order,
// newest first, opens on the hand-made mix of states rather than on copies.
const olderThanSeeds = (extra: number) => Math.max(...SEED.map(t => t.addedDaysAgo)) + 1 + extra * 0.2

function demoTorrents(): DemoTorrent[] {
  const count = DEMO_COUNT
  return Array.from({ length: count }, (_, i) => {
    const seed = SEED[i % SEED.length]
    const extra = i - SEED.length
    if (extra < 0) return seed
    if (extra < STAND_INS.length) {
      const [name, mb] = STAND_INS[extra]
      const movie = /\.mkv$|Blender/.test(name)
      return { ...seed, name, size: mb * MiB, category: movie ? 'Movies' : 'Linux', tags: movie ? 'open-movie' : 'iso', addedDaysAgo: olderThanSeeds(extra) }
    }
    // Copies that are finished seed without uploading, as most torrents in a long list do, so each
    // refresh changes only the active ones.
    return { ...seed, name: `${seed.name} (${Math.floor(i / SEED.length) + 1})`, up: seed.progress >= 1 ? 0 : seed.up, addedDaysAgo: olderThanSeeds(extra) }
  })
}

// A stable fake hash per name, so the same torrent keeps its hash between refreshes. Worked out
// once per name: actions on thousands of torrents look each one up.
const hashCache = new Map<string, string>()
function fakeHash(name: string): string {
  let known = hashCache.get(name)
  if (!known) hashCache.set(name, known = computeHash(name))
  return known
}
function computeHash(name: string): string {
  let h = 0x811c9dc5
  let out = ''
  for (let round = 0; out.length < 40; round++) {
    for (const ch of `${round}${name}`) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193)
    out += (h >>> 0).toString(16).padStart(8, '0')
  }
  return out.slice(0, 40)
}

// The fields of `next` that differ from `before`, or null when none do; all of them without `before`.
function changedFields<T extends object>(before: T | undefined, next: T): Partial<T> | null {
  if (!before) return next
  const changed: Partial<T> = {}
  let any = false
  for (const key of Object.keys(next) as (keyof T)[]) {
    if (before[key] !== next[key]) {
      changed[key] = next[key]
      any = true
    }
  }
  return any ? changed : null
}

const METADATA_MS = 15_000

// `?metadata` adds two magnet links that never find their metadata, one forced, to look at that status.
const waitingForMetadata = (): DemoTorrent[] => (new URLSearchParams(globalThis.location?.search ?? '').has('metadata')
  ? ['Magnet link without metadata', 'Forced magnet link without metadata'].map((name, i) => ({ name, size: 900 * MiB, progress: 0, down: 0, up: 0, category: '', tags: '', tracker: 'udp://tracker.opentrackr.org:1337/announce', addedDaysAgo: 0, ratio: 0, metadataAt: Infinity, options: { force_start: i === 1 } }))
  : [])
const lacksMetadata = (t: DemoTorrent) => (t.metadataAt ?? 0) > Date.now()

const folderOf = (t: DemoTorrent) => t.savePath || (t.category ? `/downloads/${t.category.toLowerCase()}` : '/downloads')
const hashOf = (t: DemoTorrent) => fakeHash(t.firstName ?? t.name)

function toTorrent(t: DemoTorrent, jitter: number, queuePosition: number): Torrent {
  if (lacksMetadata(t)) {
    // What qBittorrent says of one: nothing to download yet, and -1 for what it can't know.
    const waiting = toTorrent({ ...t, metadataAt: undefined, size: 0, progress: 0, down: 0, up: 0 }, jitter, queuePosition)
    return { ...waiting, state: t.stopped ? 'stoppedDL' : t.options?.force_start ? 'forcedMetaDL' : 'metaDL', has_metadata: false, total_size: -1, pieces_num: -1, pieces_have: 0, piece_size: -1, availability: 0 }
  }
  const done = t.progress >= 1
  const running = !t.stopped
  const dlspeed = running && !done ? Math.round(t.down * jitter) : 0
  const upspeed = running ? Math.round(t.up * (2 - jitter)) : 0
  const left = Math.round(t.size * (1 - t.progress))
  const state = !running ? (done ? 'stoppedUP' : 'stoppedDL') : t.options?.force_start ? (done ? 'forcedUP' : 'forcedDL') : done ? (upspeed > 0 ? 'uploading' : 'stalledUP') : dlspeed > 0 ? 'downloading' : 'stalledDL'
  const added = Math.round(NOW - t.addedDaysAgo * 86400)
  const downloaded = Math.round(t.size * t.progress)
  return {
    hash: hashOf(t), name: t.name, magnet_uri: `magnet:?xt=urn:btih:${hashOf(t)}`,
    category: t.category, tags: t.tags, tracker: t.tracker, trackers_count: 1, private: t.category === 'Movies', has_metadata: true,
    infohash_v1: hashOf(t), infohash_v2: t.category === 'Movies' ? '' : `${hashOf(t)}${fakeHash(`v2 ${t.firstName ?? t.name}`).slice(0, 24)}`,
    comment: t.comment ?? '', created_by: 'mktorrent 1.1', creation_date: added - 86400,
    state, progress: t.progress, size: t.size, total_size: t.size, amount_left: left, completed: downloaded,
    availability: done ? -1 : 1 + t.progress, pieces_num: 480, pieces_have: Math.round(480 * t.progress), piece_size: Math.ceil(t.size / 480),
    seq_dl: false, f_l_piece_prio: false, super_seeding: false, force_start: false, auto_tmm: false, ...t.options, priority: done ? 0 : queuePosition, popularity: Math.round(t.ratio / Math.max(t.addedDaysAgo / 30, 1) * 100) / 100,
    dlspeed, upspeed, downloaded, uploaded: Math.round(downloaded * t.ratio), total_downloaded: downloaded, total_uploaded: Math.round(downloaded * t.ratio), total_wasted: 0,
    ratio: t.ratio, eta: dlspeed > 0 ? Math.round(left / dlspeed) : 8640000,
    num_seeds: running ? 12 : 0, num_complete: 140, num_leechs: running ? 3 : 0, num_incomplete: 22, connections_count: running ? 15 : 0, connections_limit: 100,
    dl_limit: 0, up_limit: 0, ratio_limit: t.limits?.ratioLimit ?? -2, max_ratio: Math.max(t.limits?.ratioLimit ?? -1, -1), seeding_time_limit: t.limits?.seedingTimeLimit ?? -2, inactive_seeding_time_limit: t.limits?.inactiveSeedingTimeLimit ?? -2, share_limit_action: t.limits?.shareLimitAction ?? 'Default', share_limits_mode: t.limits?.shareLimitsMode ?? 'Default',
    added_on: added, completion_on: done ? added + 3600 : 0, last_activity: running ? NOW : added, seen_complete: running || done ? NOW - 300 : added,
    downloaded_session: running ? Math.round(downloaded * 0.4) : 0, uploaded_session: running ? Math.round(downloaded * t.ratio * 0.4) : 0, time_active: Math.round(t.addedDaysAgo * 86400), seeding_time: done ? Math.round(t.addedDaysAgo * 80000) : 0, reannounce: 1200,
    has_tracker_error: t.trackerIssue === 'error' || t.trackerIssue === 'unregistered', has_tracker_warning: t.trackerIssue === 'warning', has_other_announce_error: t.trackerIssue === 'down',
    save_path: folderOf(t), download_path: '', content_path: `${folderOf(t)}/${t.name}`,
  }
}

const VERSION_5_3_PREFS = new Set(['torrent_files_backup_enabled', 'torrent_files_backup_dir', 'torrent_files_finished_backup_dir_enabled', 'torrent_files_finished_backup_dir', 'remove_torrent_file_backup', 'mail_notification_encryption_type', 'web_ui_sessions_count_limit', 'i2p_pex_enabled', 'i2p_inbound_length_variance', 'i2p_outbound_length_variance', 'confirm_remove_all_tags', 'confirm_remove_tracker_from_all_torrents', 'enable_multi_connections_from_same_peer_id', 'seeding_outgoing_connections', 'max_outstanding_block_requests', 'webtorrent_stun_server', 'store_search_jobs', 'store_search_job_results', 'exclude_files_without_extension', 'load_torrent_max_directory_depth'])
const DROPPED_IN_5_3 = new Set(['export_dir', 'export_dir_fin', 'mail_notification_ssl_enabled'])

// A plain value for each preference the demo's version would report. The list loads only when
// Settings asks, so it stays out of the app's first download.
async function samplePreferences(): Promise<Record<string, unknown>> {
  const { ALL_PREFS } = await import('./preferences')
  const newer = isApiAtLeast(DEMO_WEB_API, [2, 16, 0])
  const sample = (def: PrefDef): unknown =>
    def.type === 'bool' ? false : def.type === 'int' || def.type === 'number' ? 0 : def.type === 'select' ? def.options?.[0]?.value ?? '' : ''
  const prefs: Record<string, unknown> = {}
  for (const def of ALL_PREFS) {
    if (def.type === 'custom' || (newer ? DROPPED_IN_5_3 : VERSION_5_3_PREFS).has(def.key)) continue
    prefs[def.key] = sample(def)
  }
  return { ...prefs, save_path: '/downloads', alternative_webui_enabled: true, alternative_webui_path: '/opt/qbminimal', locale: 'en', web_ui_username: 'demo', resolve_peer_countries: true }
}

// With a long torrent list (as by default) many feeds, articles and download rules too; with just a
// few torrents (?torrents=13) two feeds of four articles.
const MANY = DEMO_COUNT > 40
const FEEDS: { feed: RSSFeed; articles: RSSItem[] }[] = [
  { name: 'Distro releases', url: 'https://example.org/distros.xml' },
  { name: 'Open movies', url: 'https://example.org/movies.xml' },
  ...(MANY ? Array.from({ length: 30 }, (_, i) => ({ name: `Feed ${i + 3}`, url: `https://example.org/feed-${i + 3}.xml` })) : []),
].map(({ name, url }, index) => {
  const uid = `{demo-feed-${index}}`
  const articles: RSSItem[] = Array.from({ length: MANY ? 80 : 4 }, (_, n) => ({
    id: `${uid}-${n}`, feedUID: uid, title: `${name}: item ${n + 1}`, torrentUrl: `https://example.org/${index}/${n}.torrent`,
    date: new Date((NOW - n * 86400) * 1000).toUTCString(), isRead: n > 1,
  }))
  return { feed: { uid, path: name, url, title: name, unreadCount: articles.filter(a => !a.isRead).length, hasError: false }, articles }
})

// One result per sample torrent, so the long torrent list also gives a long list of results.
const SEARCH_HITS: SearchResult[] = demoTorrents().map((t, i) => ({
  fileName: t.name, fileUrl: `https://example.org/download/${i}.torrent`, fileSize: t.size,
  nbSeeders: Math.max(200 - i * 30, 1), nbLeechers: 10 + i, siteUrl: i % 2 ? 'https://example.org' : 'https://example.net', descrLink: `https://example.org/view/${i}`,
  engineName: i % 2 ? 'demo' : 'sample', pubDate: NOW - (i + 1) * 86_400,
}))

class DemoClient implements ApiClient {
  private torrents = [...waitingForMetadata(), ...demoTorrents()]
  private prefs: Record<string, unknown> | null = null
  private banned: string[] = []
  // Bans in the order they were made, as the peer log keeps them after an unban.
  private banLog: string[] = []
  private cookies: Cookie[] = []
  private altSpeed = false
  private limits = { down: 0, up: 0 }
  private sessionPaused = false
  private searches: { id: number; endsAt: number }[] = []
  // Tags made in the filters, before any torrent has them.
  private madeTags = new Set<string>()
  private feeds = FEEDS
  // The names of .torrent files read on Add, which sends only their hash when files are chosen.
  private readNames = new Map<string, string>()
  private rules: Record<string, RSSRule> = MANY ? Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`Rule ${i + 1}`, { enabled: i % 3 > 0, mustContain: `show ${i + 1}` } as RSSRule])) : {}
  private creatorTasks: TorrentCreatorTask[] = []
  private lastTask = 0
  private plugins: SearchPlugin[] = [
    { name: 'demo', fullName: 'Demo search', version: '1.0', enabled: true, supportedCategories: [{ id: 'all', name: 'All categories' }, { id: 'movies', name: 'Movies' }, { id: 'tv', name: 'TV shows' }, { id: 'software', name: 'Software' }] },
    { name: 'sample', fullName: 'Sample index', version: '0.4', enabled: true, supportedCategories: [{ id: 'all', name: 'All categories' }, { id: 'books', name: 'Books' }] },
    { name: 'archive', fullName: 'Internet Archive', version: '2.3', enabled: false },
  ]
  private rid = 0
  // Each change of qBittorrent's language and when it was made.
  private locales: { at: number; locale: string }[] = []
  // The language it ran in before the first change.
  private startedIn: string | undefined

  private find = (hash: string) => this.torrents.find(t => hashOf(t) === hash)
  // One pass over the torrents, so changing thousands at once stays quick.
  private each(hashes: string[], change: (t: DemoTorrent) => void) {
    const wanted = new Set(hashes)
    for (const t of this.torrents) if (wanted.has(hashOf(t))) change(t)
  }

  onUnauthorized(): void {}
  // Signing in lasts for the browser session, so a reload keeps the demo open; ?signedin in the
  // address skips the form, for trying it on a device.
  async checkSession() {
    if (new URLSearchParams(globalThis.location?.search ?? '').has('signedin')) return true
    try { return sessionStorage.getItem(DEMO_SESSION_KEY) === '1' } catch { return false }
  }
  async login() {
    try { sessionStorage.setItem(DEMO_SESSION_KEY, '1') } catch { /* private mode: sign in each time */ }
    return true
  }
  async logout() {
    try { sessionStorage.removeItem(DEMO_SESSION_KEY) } catch { /* nothing kept */ }
  }

  // The demo keeps its settings in the browser only.
  async loadClientData(_keys: string[]): Promise<Record<string, unknown> | null> { return null }
  async storeClientData(_data: Record<string, unknown>) { return false }

  async getAppVersion() { return DEMO_QBITTORRENT }
  async getWebApiVersion() { return DEMO_WEB_API }
  async getBuildInfo() { return { qt: '6.8.2', libtorrent: '2.0.11.0', boost: '1.86.0', openssl: '3.4.1', zlib: '1.3.1', bitness: 64, platform: 'linux' } }
  async getProcessInfo() { return { launch_time: NOW - 26 * 3600 } }
  async shutdown() {}

  // The demo's qBittorrent runs in the language the app shows, as if it always had, until the
  // language is changed.
  private startLocale = () => qbittorrentLocale(currentLanguage())

  async getPreferences() {
    this.prefs ??= { ...await samplePreferences(), locale: this.startLocale() }
    return { ...this.prefs, banned_IPs: this.banned.join('\n') }
  }

  async setPreferences(changes: Record<string, unknown>) {
    // A new language: qBittorrent loads it at once and says so in its log.
    const before = (this.prefs ?? { locale: this.startLocale() }).locale
    if (typeof changes.locale === 'string' && changes.locale !== before) {
      this.startedIn ??= String(before)
      this.locales.push({ at: Date.now() / 1000, locale: changes.locale })
    }
    this.prefs = { ...(this.prefs ?? { ...await samplePreferences(), locale: this.startLocale() }), ...changes }
    if (typeof changes.banned_IPs === 'string') this.banned = changes.banned_IPs.split('\n').filter(Boolean)
  }

  async getDirectoryContent(dirPath: string) {
    const base = dirPath.replace(/\/+$/, '')
    return ['downloads', 'media', 'backups'].map(name => `${base}/${name}`)
  }

  async getFreeSpaceAtPath() { return 512 * GiB }
  async getCookies() { return this.cookies }
  async setCookies(cookies: Cookie[]) { this.cookies = cookies }
  async rotateApiKey() { return `qbt_${fakeHash(String(Date.now())).slice(0, 32)}` }
  async deleteApiKey() {}
  async getNetworkInterfaces() { return [{ name: 'eth0', value: 'eth0' }] }
  async getInterfaceAddresses() { return ['192.0.2.10'] }
  async sendTestEmail() {}

  // What the last update sent, so the next one sends only what changed, as qBittorrent does. A
  // full list every time made every card and row draw again every two seconds.
  private sent: { rid: number; torrents: Record<string, Torrent>; trackers: string; state: ServerState } | null = null

  async getMainData(rid = 0): Promise<MainDataUpdate> {
    this.rid++
    // Speeds wobble by up to 15% either way.
    const jitter = 0.85 + Math.random() * 0.3
    const unfinished = this.torrents.filter(t => t.progress < 1)
    const queue = new Map(unfinished.map((t, i) => [t, i + 1]))
    const list = this.torrents.map(t => toTorrent(t, this.sessionPaused ? 0 : jitter, queue.get(t) ?? 0))
    const trackers: Record<string, string[]> = {}
    for (const t of list) (trackers[t.tracker] ??= []).push(t.hash)
    const dl = list.reduce((sum, t) => sum + t.dlspeed, 0)
    const ul = list.reduce((sum, t) => sum + t.upspeed, 0)
    const state: ServerState = {
      refresh_interval: 1500, connection_status: 'connected', dht_nodes: 312, dl_info_speed: dl, up_info_speed: ul,
      dl_info_data: 146 * GiB, up_info_data: 83 * GiB, dl_rate_limit: this.limits.down, up_rate_limit: this.limits.up,
      free_space_on_disk: 512 * GiB, alltime_dl: 4.1 * 1024 * GiB, alltime_ul: 8.6 * 1024 * GiB, global_ratio: '2.10',
      total_peer_connections: 46, use_alt_speed_limits: this.altSpeed, session_state: this.sessionPaused,
      last_external_address_v4: '203.0.113.7', total_wasted_session: 212 * 1024 * 1024,
      read_cache_hits: '0', read_cache_overload: '0', write_cache_overload: '0', total_buffers_size: 0,
      queued_io_jobs: 0, average_time_queue: 0, total_queued_size: 0,
    }
    const torrents = Object.fromEntries(list.map(t => [t.hash, t]))
    const trackersJson = JSON.stringify(trackers)
    const previous = this.sent?.rid === rid && rid > 0 ? this.sent : null
    this.sent = { rid: this.rid, torrents, trackers: trackersJson, state }
    if (!previous) return { rid: this.rid, full_update: true, torrents, trackers, server_state: state }
    return {
      rid: this.rid,
      torrents: Object.fromEntries(list.flatMap(t => {
        const before = previous.torrents[t.hash]
        const changed = changedFields(before, t)
        return changed ? [[t.hash, changed]] : []
      })),
      torrents_removed: Object.keys(previous.torrents).filter(hash => !torrents[hash]),
      ...(trackersJson === previous.trackers ? {} : { trackers }),
      server_state: changedFields(previous.state, state) ?? {},
    }
  }

  async toggleSpeedLimitsMode() { this.altSpeed = !this.altSpeed }
  async setGlobalDownloadLimit(limit: number) { this.limits.down = Math.max(limit, 0) }
  async setGlobalUploadLimit(limit: number) { this.limits.up = Math.max(limit, 0) }
  async pauseSession() { this.sessionPaused = true }
  async resumeSession() { this.sessionPaused = false }
  async banPeers(peers: string[]) {
    const ips = peers.map(p => p.replace(/:\d+$/, '').replace(/^\[|\]$/g, ''))
    this.banLog.push(...ips.filter(ip => !this.banned.includes(ip)))
    this.banned = [...new Set([...this.banned, ...ips])]
  }

  // What a link's torrent is called: as the search result, article or magnet link says.
  private nameFor(url: string): string {
    return SEARCH_HITS.find(hit => hit.fileUrl === url)?.fileName
      ?? FEEDS.flatMap(f => f.articles).find(article => article.torrentUrl === url)?.title
      ?? this.readNames.get(url)
      ?? (/^magnet:/i.test(url) ? new URLSearchParams(url.slice(url.indexOf('?') + 1)).get('dn') || /btih:([^&]+)/i.exec(url)?.[1] || url : url.split('/').pop()?.replace(/\.torrent$/i, '') || url)
  }

  async addTorrents(params: Record<string, string>, files: File[]) {
    const magnets = new Set<string>()
    const names = [...(params.urls ?? '').split('\n').filter(Boolean).map(url => {
      const name = this.nameFor(url)
      if (/^magnet:/i.test(url)) magnets.add(name)
      return name
    }), ...files.map(f => f.name.replace(/\.torrent$/, ''))]
    for (const name of names) {
      if (!this.torrents.some(t => t.name === name)) {
        this.torrents.push({ name, size: 900 * MiB, progress: 0, down: 1_800_000, up: 20_000, category: params.category ?? '', tags: params.tags ?? '', tracker: 'udp://tracker.opentrackr.org:1337/announce', addedDaysAgo: 0, ratio: 0, stopped: params.stopped === 'true', savePath: params.savepath, ...(magnets.has(name) && { metadataAt: Date.now() + METADATA_MS }) })
      }
    }
    return { success_count: Math.max(names.length, 1), failure_count: 0, pending_count: 0 }
  }

  async getTorrentsInfo() {
    const unfinished = this.torrents.filter(t => t.progress < 1)
    return this.torrents.map(t => toTorrent(t, 1, unfinished.indexOf(t) + 1))
  }

  async addTorrentUrl(url: string, options: { savePath?: string; category?: string } = {}) {
    return this.addTorrents({ urls: url, category: options.category ?? '', ...(options.savePath && { savepath: options.savePath }) }, [])
  }

  async parseMetadata(files: File[]) {
    for (const file of files) this.readNames.set(fakeHash(file.name), file.name.replace(/\.torrent$/, ''))
    return files.map(file => ({ hash: fakeHash(file.name), info: { name: file.name.replace(/\.torrent$/, ''), length: 2 * MiB, files: [{ path: 'Demo/video.mkv', length: 1.5 * MiB }, { path: 'Demo/readme.txt', length: 0.5 * MiB }] } }))
  }

  // Like a magnet link finding peers: only the hash for the first ~2 seconds, then the file list.
  private metadataAsked = new Map<string, number>()
  async cancelFetchMetadata(source: string) { this.metadataAsked.delete(source) }
  // Not a real .torrent: just enough to show the file being saved.
  async saveMetadata(source: string) { return new Blob([`d4:infod4:name${fakeHash(source).length}:${fakeHash(source)}ee`], { type: 'application/x-bittorrent' }) }
  async exportTorrent(hash: string) { return new Blob([`d4:infod4:name${hash.length}:${hash}ee`], { type: 'application/x-bittorrent' }) }
  async fetchMetadata(source: string) {
    const first = this.metadataAsked.get(source) ?? Date.now()
    this.metadataAsked.set(source, first)
    if (Date.now() - first < 2000) return { hash: fakeHash(source) }
    const many = manyFiles('Collection')
    if (many.length) return { hash: fakeHash(source), info: { name: 'Collection', length: many.reduce((sum, file) => sum + file.length, 0), files: many } }
    return {
      hash: fakeHash(source),
      info: {
        name: 'Big.Buck.Bunny.and.Friends.Complete.Collection.2008-2024.2160p.UHD.BluRay.REMUX.HDR10.HEVC.DTS-HD.MA.5.1',
        length: 9 * MiB,
        files: [
          { path: 'Big.Buck.Bunny.and.Friends.Complete.Collection.2008-2024.2160p.UHD.BluRay.REMUX.HDR10.HEVC.DTS-HD.MA.5.1/Season 01/Big.Buck.Bunny.and.Friends.S01E01.The.Very.First.Morning.In.The.Meadow.2160p.UHD.BluRay.REMUX.mkv', length: 4 * MiB },
          { path: 'Big.Buck.Bunny.and.Friends.Complete.Collection.2008-2024.2160p.UHD.BluRay.REMUX.HDR10.HEVC.DTS-HD.MA.5.1/Season 01/Big.Buck.Bunny.and.Friends.S01E02.A.Squirrel.Named.Frank.2160p.UHD.BluRay.REMUX.mkv', length: 3 * MiB },
          { path: 'Big.Buck.Bunny.and.Friends.Complete.Collection.2008-2024.2160p.UHD.BluRay.REMUX.HDR10.HEVC.DTS-HD.MA.5.1/Subtitles/English (SDH)/Big.Buck.Bunny.and.Friends.S01E01.en.sdh.forced.srt', length: 0.5 * MiB },
          { path: 'Big.Buck.Bunny.and.Friends.Complete.Collection.2008-2024.2160p.UHD.BluRay.REMUX.HDR10.HEVC.DTS-HD.MA.5.1/Subtitles/English (SDH)/Big.Buck.Bunny.and.Friends.S01E02.en.sdh.forced.srt', length: 0.5 * MiB },
          { path: 'Big.Buck.Bunny.and.Friends.Complete.Collection.2008-2024.2160p.UHD.BluRay.REMUX.HDR10.HEVC.DTS-HD.MA.5.1/readme.txt', length: 1 * MiB },
        ],
      },
    }
  }

  async pauseTorrents(hashes: string[]) { this.each(hashes, t => { t.stopped = true }) }
  async resumeTorrents(hashes: string[]) { this.each(hashes, t => { t.stopped = false }) }
  async deleteTorrents(hashes: string[]) {
    const gone = new Set(hashes)
    this.torrents = this.torrents.filter(t => !gone.has(hashOf(t)))
  }
  async recheckTorrents() {}
  async reannounceTorrents() {}
  // The queue is the unfinished torrents in list order; moving them reorders those places only.
  async moveInQueue(hashes: string[], move: QueueMove) {
    const slots = this.torrents.flatMap((t, i) => (t.progress < 1 ? [i] : []))
    const queue = slots.map(i => this.torrents[i])
    const chosen = new Set(hashes)
    const picked = (t: DemoTorrent) => chosen.has(hashOf(t))
    if (move === 'top' || move === 'bottom') {
      const moving = queue.filter(picked)
      const rest = queue.filter(t => !picked(t))
      queue.splice(0, queue.length, ...(move === 'top' ? [...moving, ...rest] : [...rest, ...moving]))
    } else if (move === 'up') {
      for (let i = 1; i < queue.length; i++) if (picked(queue[i]) && !picked(queue[i - 1])) [queue[i - 1], queue[i]] = [queue[i], queue[i - 1]]
    } else {
      for (let i = queue.length - 2; i >= 0; i--) if (picked(queue[i]) && !picked(queue[i + 1])) [queue[i], queue[i + 1]] = [queue[i + 1], queue[i]]
    }
    slots.forEach((slot, i) => { this.torrents[slot] = queue[i] })
  }
  private setOption(hashes: string[], key: keyof NonNullable<DemoTorrent['options']>, value?: boolean) {
    this.each(hashes, t => { t.options = { ...t.options, [key]: value ?? !t.options?.[key] } })
  }
  async setForceStart(hashes: string[], value: boolean) {
    if (value) this.each(hashes, t => { t.stopped = false })
    this.setOption(hashes, 'force_start', value)
  }
  async toggleSequentialDownload(hashes: string[]) { this.setOption(hashes, 'seq_dl') }
  async toggleFirstLastPiecePrio(hashes: string[]) { this.setOption(hashes, 'f_l_piece_prio') }
  async setSuperSeeding(hashes: string[], value: boolean) { this.setOption(hashes, 'super_seeding', value) }
  async setAutoManagement(hashes: string[], value: boolean) { this.setOption(hashes, 'auto_tmm', value) }
  async setLocation() {}
  async setDownloadPath() {}
  async setComment(hashes: string[], comment: string) { this.each(hashes, t => { t.comment = comment }) }
  async renameTorrent(hash: string, name: string) { this.each([hash], t => { t.firstName ??= t.name; t.name = name }) }
  async setDownloadLimit() {}
  async setUploadLimit() {}
  async setShareLimits(hashes: string[], limits: ShareLimits) { this.each(hashes, t => { t.limits = limits }) }

  async getTorrentFiles(hash: string): Promise<TorrentFile[]> {
    const t = this.find(hash)
    if (!t || lacksMetadata(t)) return []
    const many = manyFiles(t.name)
    if (many.length) return many.map(({ path, length }, index) => ({ index, name: path, size: length, progress: t.progress, priority: index % 40 === 7 ? 0 : 1 }))
    return [
      { index: 0, name: `${t.name}/${t.name}`, size: t.size * 0.98, progress: t.progress, priority: 1 },
      { index: 1, name: `${t.name}/SHA256SUMS`, size: 1024, progress: 1, priority: 1 },
      { index: 2, name: `${t.name}/extras/notes.txt`, size: t.size * 0.02, progress: t.progress, priority: 0 },
    ]
  }

  async setFilePriority() {}
  async renameFile() {}
  async renameFolder() {}

  async getPieceStates(hash: string) {
    const t = this.find(hash)
    if (t && lacksMetadata(t)) return []
    const progress = t?.progress ?? 0
    return Array.from({ length: 480 }, (_, i) => (i / 480 < progress ? 2 : progress > 0 && i / 480 < progress + 0.02 ? 1 : 0))
  }

  async getPieceAvailability(hash: string) {
    return (await this.getPieceStates(hash)).map((_, i) => (i % 97 === 0 ? 0 : 1 + (i % 4)))
  }

  async getSSLParameters() { return { ssl_certificate: '', ssl_private_key: '', ssl_dh_params: '' } }
  async setSSLParameters() {}

  async getTorrentTrackers(hash: string): Promise<TorrentTracker[]> {
    const torrent = this.find(hash)
    const url = torrent?.tracker ?? ''
    // The message a tracker with a problem would send.
    const messages: Record<string, string> = { unregistered: 'Unregistered torrent', error: 'Tracker error', down: 'Connection timed out', warning: 'Slow down' }
    const msg = messages[torrent?.trackerIssue ?? ''] ?? ''
    return [
      { url: '** [DHT] **', status: 2, tier: '', num_peers: 40, num_seeds: 30, num_leeches: 10, num_downloaded: 0, msg: '' },
      { url, status: torrent?.trackerIssue && torrent.trackerIssue !== 'warning' ? 4 : 2, tier: 0, num_peers: 160, num_seeds: 140, num_leeches: 20, num_downloaded: 900, msg },
    ]
  }

  async addTrackers() {}
  async editTracker() {}
  async removeTrackers() {}

  async getTorrentPeers(): Promise<TorrentPeers> {
    return {
      peers: {
        '203.0.113.5:51413': {
          ip: '203.0.113.5', port: 51413, client: 'qBittorrent 5.1.2', peer_id_client: 'qBittorrent 5.1.2', country: 'Germany', country_code: 'de',
          progress: 1, dl_speed: 0, up_speed: 120_000, downloaded: 0, uploaded: 84_000_000, relevance: 0, connection: 'BT',
          flags: 'u I H X E', flags_desc: 'u = Peer is interested and you are choked\nI = Incoming connection\nH = Peer from DHT\nX = Peer from PEX\nE = Encrypted traffic',
          files: 'archlinux-2026.11.01-x86_64.iso',
        },
        '198.51.100.20:6881': {
          ip: '198.51.100.20', port: 6881, client: 'Transmission 4.0.6', peer_id_client: 'Transmission 4.0.6', country: 'Canada', country_code: 'ca',
          progress: 0.42, dl_speed: 80_000, up_speed: 0, downloaded: 31_000_000, uploaded: 0, relevance: 0.58, connection: 'μTP',
          flags: 'D P', flags_desc: 'D = Downloading from the peer\nP = µTP connection',
          files: 'Sintel.2010.1080p.mkv\nSintel.2010.1080p.srt',
        },
      },
      showFlags: true,
    }
  }

  async addPeers(hashes: string[], peers: string[]) {
    return Object.fromEntries(hashes.map(hash => [hash, { added: peers.length, failed: 0 }]))
  }

  async getWebSeeds(): Promise<WebSeed[]> { return [] }
  async addWebSeeds() {}
  async editWebSeed() {}
  async removeWebSeeds() {}

  // Categories made or changed in the demo, over the ones its torrents have.
  private categories = new Map<string, TorrentCategory>()
  async getCategories(): Promise<Record<string, TorrentCategory>> {
    const names = [...new Set([...this.torrents.map(t => t.category).filter(Boolean), ...this.categories.keys()])]
    const limits = isApiAtLeast(DEMO_WEB_API, [2, 16, 2]) ? { ratio_limit: -2, seeding_time_limit: -2, inactive_seeding_time_limit: -2, share_limit_action: 'Default', share_limits_mode: 'Default' } : {}
    return Object.fromEntries(names.map(name => [name, this.categories.get(name) ?? { name, savePath: `/downloads/${name.toLowerCase()}`, download_path: null, ...limits }]))
  }

  private keepCategory(name: string, savePath: string, extras?: CategoryExtras) {
    const params = extras ? categoryParams(extras) : {}
    const number = (value: unknown) => (value === undefined ? -2 : Number(value))
    this.categories.set(name, {
      name,
      savePath,
      download_path: params.downloadPathEnabled === '' || !extras ? null : extras.incomplete === 'own' ? extras.downloadPath : false,
      ...(extras?.limits && {
        ratio_limit: number(params.ratioLimit),
        seeding_time_limit: number(params.seedingTimeLimit),
        inactive_seeding_time_limit: number(params.inactiveSeedingTimeLimit),
        share_limit_action: String(params.shareLimitAction),
        share_limits_mode: String(params.shareLimitsMode),
      }),
    })
  }
  async createCategory(name: string, savePath: string, extras?: CategoryExtras) { this.keepCategory(name, savePath, extras) }
  async editCategory(name: string, savePath: string, extras?: CategoryExtras) { this.keepCategory(name, savePath, extras) }
  async removeCategories(names: string[]) {
    // Its subcategories go with it, and the torrents move to the category above, as in qBittorrent.
    for (const name of names) {
      const within = (category: string) => category === name || category.startsWith(`${name}/`)
      for (const category of this.categories.keys()) if (within(category)) this.categories.delete(category)
      this.torrents.forEach(t => { if (within(t.category)) t.category = name.slice(0, Math.max(name.lastIndexOf('/'), 0)) })
    }
  }
  async setCategory(hashes: string[], category: string) { this.each(hashes, t => { t.category = category }) }
  async getTags() { return [...new Set([...this.madeTags, ...this.torrents.flatMap(t => parseTags(t.tags))])] }
  async createTags(tags: string[]) { tags.forEach(tag => this.madeTags.add(tag)) }
  async deleteTags(tags: string[]) { tags.forEach(tag => this.madeTags.delete(tag)); void this.removeTags(this.torrents.map(t => hashOf(t)), tags) }
  // Tags change on the torrents, so renaming one in the filters shows in the demo.
  async addTags(hashes: string[], tags: string[]) {
    this.each(hashes, t => { t.tags = [...new Set([...parseTags(t.tags), ...tags])].join(', ') })
  }
  async removeTags(hashes: string[], tags: string[]) {
    this.each(hashes, t => { t.tags = parseTags(t.tags).filter(tag => !tags.includes(tag)).join(', ') })
  }

  async createTorrent(params: Record<string, string>) {
    const taskID = `demo-${++this.lastTask}`
    this.creatorTasks.push({ taskID, sourcePath: params.sourcePath ?? '', status: 'Finished', progress: 100, timeAdded: new Date().toISOString() })
    return taskID
  }

  async getTorrentCreatorTasks() { return this.creatorTasks }
  async deleteTorrentCreatorTask(taskID: string) { this.creatorTasks = this.creatorTasks.filter(task => task.taskID !== taskID) }

  async getRSS() { return { feeds: this.feeds.map(f => f.feed), folders: [], articles: Object.fromEntries(this.feeds.map(f => [f.feed.uid, f.articles])) } }
  async addRSSFeed() {}
  async addRSSFolder() {}
  async removeRSSFeed() {}
  async moveRSSItem() {}
  async refreshRSSItem() {}
  async setRSSFeedURL() {}
  async setRSSFeedRefreshInterval() {}
  async markAsRead(itemPath: string, articleId?: string) {
    this.feeds = this.feeds.map(({ feed, articles }) => {
      if (itemPath && feed.path !== itemPath) return { feed, articles }
      const read = articles.map(article => (articleId === undefined || article.id === articleId ? { ...article, isRead: true } : article))
      return { feed: { ...feed, unreadCount: read.filter(article => !article.isRead).length }, articles: read }
    })
  }
  async getRSSRules() { return { ...this.rules } }
  async setRSSRule(name: string, rule: RSSRule) { this.rules = { ...this.rules, [name]: rule } }

  async renameRSSRule(ruleName: string, newRuleName: string) {
    const { [ruleName]: rule, ...rest } = this.rules
    this.rules = rule ? { ...rest, [newRuleName]: rule } : rest
  }

  async removeRSSRule(name: string) {
    const { [name]: _removed, ...rest } = this.rules
    this.rules = rest
  }

  async getRSSMatchingArticles() { return { 'Distro releases': ['Distro releases: item 1'] } }

  // Each search runs for a few seconds, so the spinner and stop button can be seen.
  async startSearch() {
    const id = (this.searches.at(-1)?.id ?? 0) + 1
    this.searches = [...this.searches, { id, endsAt: Date.now() + 4000 }]
    return { id }
  }
  async stopSearch(id: number) { this.searches = this.searches.map(s => (s.id === id ? { ...s, endsAt: Math.min(s.endsAt, Date.now()) } : s)) }
  async deleteSearch(id: number) { this.searches = this.searches.filter(s => s.id !== id) }
  async getSearchStatus(): Promise<SearchJob[]> {
    return this.searches.map(s => ({ id: s.id, status: Date.now() < s.endsAt ? 'Running' : 'Stopped', total: SEARCH_HITS.length }))
  }
  async getSearchResults(id: number) {
    const search = this.searches.find(s => s.id === id)
    return { results: SEARCH_HITS, status: search && Date.now() < search.endsAt ? 'Running' : 'Stopped' }
  }
  async downloadSearchTorrent(url: string) { await this.addTorrents({ urls: url }, []) }
  async searchPlugins() { return this.plugins }
  async installSearchPlugin() {}
  async uninstallSearchPlugin(names: string[]) { this.plugins = this.plugins.filter(p => !names.includes(p.name)) }
  async enableSearchPlugin(names: string[], enable: boolean) { this.plugins = this.plugins.map(p => (names.includes(p.name) ? { ...p, enabled: enable } : p)) }
  async updateSearchPlugins() {}

  async getLogs(levels: LogLevels, lastKnownId = -1): Promise<LogEntry[]> {
    // The language set at a moment: the one it started in until the first change.
    const startedIn = this.startedIn ?? (this.prefs?.locale as string | undefined) ?? this.startLocale()
    const localeAt = (time: number) => this.locales.findLast(change => change.at <= time)?.locale ?? startedIn
    const texts = [startedIn, ...this.locales.map(change => change.locale)].some(locale => locale !== 'en') ? (await import('./demoLogTexts.json')).default as LogTexts : null
    const line = (time: number, logLine: LogLine) => logText(texts, localeAt(time), logLine)
    const all: LogEntry[] = [
      { id: 0, timestamp: NOW - 26 * 3600, type: 1, message: line(NOW - 26 * 3600, ['qBittorrent %1 started. Process ID: %2', DEMO_QBITTORRENT, '4711']) },
      { id: 1, timestamp: NOW - 26 * 3600 + 2, type: 2, message: line(NOW - 26 * 3600 + 2, ['Successfully listening on IP. IP: "%1". Port: "%2/%3"', '0.0.0.0', 'TCP', '51413']) },
      ...DEMO_LOG_LINES.map((logLine, i) => ({ id: 2 + i, timestamp: NOW - 500 + i * 8, type: i % 9 === 4 ? 4 : 2, message: line(NOW - 500 + i * 8, logLine) })),
    ]
    // A new entry every 20 seconds, so the log moves as a real one does.
    const since = Math.floor((Date.now() / 1000 - NOW) / 20)
    for (let i = 1; i <= since; i++) {
      const time = NOW + i * 20
      all.push({ id: 1 + DEMO_LOG_LINES.length + i, timestamp: time, type: 2, message: line(time, DEMO_LOG_LINES[i % DEMO_LOG_LINES.length]) })
    }
    // Each change of language is logged when it's made, in the new language, as qBittorrent does.
    this.locales.forEach(({ at, locale }, i) => all.push({ id: 1_000_000 + i, timestamp: Math.floor(at), type: 1, message: line(at, ['Load qBittorrent translation successful. Locale: %1.', locale]) }))
    all.sort((a, b) => a.timestamp - b.timestamp || a.id - b.id)
    // Numbered in time order, as qBittorrent does, so asking for what's newer than an id works.
    all.forEach((entry, i) => { entry.id = i })
    const wanted = { 1: levels.normal, 2: levels.info, 4: levels.warning, 8: levels.critical } as Record<number, boolean>
    return all.filter(entry => wanted[entry.type] && entry.id > lastKnownId)
  }

  async getPeerLog(lastKnownId = -1): Promise<PeerLogEntry[]> {
    // A few addresses the IP filter turned away, then any banned here.
    const blocked: PeerLogEntry[] = [
      { id: 0, timestamp: NOW - 420, ip: '198.51.100.23', blocked: true, reason: 'IP filter' },
      { id: 1, timestamp: NOW - 260, ip: '203.0.113.88', blocked: true, reason: 'IP filter' },
      { id: 2, timestamp: NOW - 90, ip: '192.0.2.140', blocked: false, reason: 'Too many failed hash checks' },
    ]
    return [...blocked, ...this.banLog.map((ip, i) => ({ id: blocked.length + i, timestamp: NOW, ip, blocked: false, reason: 'Banned manually' }))].filter(entry => entry.id > lastKnownId)
  }
}

export const demoClient = /* @__PURE__ */ new DemoClient()
