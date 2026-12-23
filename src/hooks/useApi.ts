import { useCallback, useEffect, useRef } from 'react'
import { keepPredictions, setPredictionCache } from '@/lib/predictedChanges'
import { hashKey, notifyManager, useMutation, useQuery, useQueryClient, type QueryClient, type QueryKey } from '@tanstack/react-query'
import { reportFailure, toast } from '@/hooks/use-toast'
import { hasStatus, qbitClient, type LogLevels, type SearchPlugin } from '@/lib/api'
import { compareText } from '@/lib/collate'
import { disguiseTorrents, incognitoName, incognitoOn, useIncognito } from '@/lib/incognito'
import { supportsFeature, type ApiFeature } from '@/lib/apiVersion'
import { parseBannedPeers, removeBannedPeer } from '@/lib/bannedPeers'
import { finishFinder } from '@/lib/finished'
import { addedMatcher } from '@/lib/alreadyAdded'
import { applyMainDataUpdate, dropIncomplete, totalSpeeds, type MainData, refreshEvery, shareMainData } from '@/lib/mainData'
import { useDisplayOption } from '@/lib/displayOptions'
import { finishNoticesOn, notifyInBackground, useFinishNotices } from '@/lib/notify'
import { PIECE_DONE } from '@/lib/pieces'
import { isErrored } from '@/lib/statusNotes'
import { recordSpeeds, recordTorrentSpeeds } from '@/lib/speedHistory'
import { plainText, type RSSData } from '@/lib/rss'
import type { RSSRule, Torrent, TorrentPeers } from '@/types'
import { t } from '@/i18n'

// React Query hooks over the API client. Every query only runs once signed in, because the app
// shows the login form instead of these pages until then.

const FAST = 2000
const NORMAL = 5000
// In a tab in the background, where only the notice of a finished torrent waits for the answer.
const BACKGROUND = 10_000

// When this browser last changed something on the server.
let lastChange = 0

// A change on the server, followed by refreshing whatever it affects. When it fails, `failed`
// (a title, or one picked from the change itself) is shown as a notification. Leave it out to
// handle errors where the change is made.
function useServerChange<Vars>(run: (vars: Vars) => Promise<unknown>, affects: QueryKey[], failed?: string | ((vars: Vars) => string)) {
  const queryClient = useQueryClient()
  const refresh = () => {
    lastChange = Date.now()
    return Promise.all(affects.map(queryKey => queryClient.invalidateQueries({ queryKey })))
  }
  return useMutation({
    mutationFn: run,
    onSuccess: refresh,
    onError: (error, vars) => {
      if (failed) reportFailure(typeof failed === 'function' ? failed(vars) : failed, error)
      // Part of it may have been done, as when one of many renames is refused.
      void refresh()
    },
  })
}

interface Job {
  work: () => Promise<unknown>
  // The notification title if it fails.
  failed: string
}

// --- Application ---

export const usePreferences = () => useQuery({
  queryKey: ['preferences'],
  queryFn: () => qbitClient.getPreferences(),
  // Edits live outside the query, so a refresh never overwrites what's being typed.
  refetchOnWindowFocus: false,
})

export const useSavePreferences = () =>
  useServerChange((changes: Record<string, unknown>) => qbitClient.setPreferences(changes), [['preferences'], ['bannedPeers']], t('Failed to save settings'))

const APP_VERSION = { queryKey: ['app', 'version'], queryFn: () => qbitClient.getAppVersion() }
const WEB_API_VERSION = { queryKey: ['app', 'webApiVersion'], queryFn: () => qbitClient.getWebApiVersion(), staleTime: Infinity }
const BUILD_INFO = { queryKey: ['app', 'buildInfo'], queryFn: () => qbitClient.getBuildInfo() }
const PROCESS_INFO = { queryKey: ['app', 'processInfo'], queryFn: () => qbitClient.getProcessInfo() }
export const useAppVersion = () => useQuery(APP_VERSION)
export const useWebApiVersion = () => useQuery(WEB_API_VERSION)
export const useBuildInfo = () => useQuery(BUILD_INFO)
export const useProcessInfo = () => useQuery(PROCESS_INFO)

// What Settings shows in About and beside the update, asked for once signed in while the browser
// is idle, so Settings opens whole instead of its rows appearing one by one.
export function prefetchSettings(client: QueryClient) {
  void client.prefetchQuery(APP_VERSION)
  void client.prefetchQuery(WEB_API_VERSION)
  void client.prefetchQuery(BUILD_INFO)
  void client.prefetchQuery(PROCESS_INFO)
  void client.prefetchQuery({ queryKey: ['preferences'], queryFn: () => qbitClient.getPreferences() })
}

// Whether the running qBittorrent has a newer Web API feature. False until its version is known.
export function useApiFeature(feature: ApiFeature): boolean {
  return supportsFeature(useWebApiVersion().data, feature)
}

// --- Live state from sync/maindata ---

const MAIN_DATA: QueryKey = ['torrents', 'maindata']

// A torrent's name in a message: in incognito mode its stand-in.
const shownName = (torrent: Torrent) => (incognitoOn() ? incognitoName(torrent.hash, torrent.size, torrent.name) : torrent.name)

const findFinished = finishFinder()
// A notification outside the page when it's in the background, a message on it otherwise.
function announceFinished(torrents: Torrent[]) {
  for (const torrent of torrents) {
    const name = shownName(torrent)
    if (!notifyInBackground(t('Download finished'), name)) toast.success(t('Download finished'), { description: name })
  }
}

// One incremental request every 1.5 seconds (refreshEvery) feeds the torrent list, the speeds, and the status.
// Its key starts with 'torrents', so refreshing ['torrents'] after an action refreshes it too.
// Lets predicted actions change the list in place (lib/predictedChanges).
export function installPredictions(queryClient: QueryClient) {
  setPredictionCache({
    read: () => queryClient.getQueryData<MainData>(MAIN_DATA)?.torrents,
    write: change => queryClient.setQueryData<MainData>(MAIN_DATA, data => (data ? { ...data, torrents: change(data.torrents) } : data)),
  })
}

// The graphs take their speeds from the list as it's put on screen, so both change together. A change
// made here meanwhile, such as Stop, corrects the latest point rather than adding one.
export function recordSpeedsFrom(queryClient: QueryClient) {
  const key = hashKey(MAIN_DATA)
  return queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || event.action.type !== 'success' || event.query.queryHash !== key) return
    const { torrents } = event.query.state.data as MainData
    const replace = !!event.action.manual
    const time = Date.now()
    // In the same turn as React Query tells the list and the details, so they're drawn together. At
    // once, the graphs were drawn first and a long list up to a second later.
    notifyManager.schedule(() => {
      recordSpeeds({ time, ...totalSpeeds(torrents) }, replace)
      recordTorrentSpeeds(time, torrents, replace)
    })
  })
}

function useMainData<T>(select: (data: MainData) => T) {
  const queryClient = useQueryClient()
  const notices = useFinishNotices()
  const tabSpeeds = useDisplayOption('tabSpeeds')
  return useQuery({
    queryKey: MAIN_DATA,
    queryFn: async ({ signal }) => {
      const askedAt = performance.now()
      const update = await qbitClient.getMainData(queryClient.getQueryData<MainData>(MAIN_DATA)?.rid ?? 0)
      // Cancelled meanwhile (an action asks again at once): its answer is dropped, so it mustn't let
      // predictions go either, or what qBittorrent sent with it would be lost with it.
      if (signal.aborted) throw signal.reason
      // Merged into the list as it is now, which may hold actions predicted meanwhile.
      const previous = queryClient.getQueryData<MainData>(MAIN_DATA) ?? null
      // The whole list again means qBittorrent restarted, maybe as a newer version.
      if (previous?.rid && update.full_update) void queryClient.invalidateQueries({ queryKey: ['app'] })
      // Made with a torrent that was added, by an RSS rule or in another browser.
      if (previous?.rid) {
        if (update.categories || update.categories_removed) void queryClient.invalidateQueries({ queryKey: ['categories'] })
        if (update.tags || update.tags_removed) void queryClient.invalidateQueries({ queryKey: ['tags'] })
      }
      const merged = applyMainDataUpdate(previous, update)
      // After the predictions: a torrent just deleted here can still be sent, without its name.
      const next = dropIncomplete({ ...merged, torrents: keepPredictions(merged.torrents, askedAt, update.full_update ? merged.torrents : update.torrents ?? {}) }, update)
      const finished = findFinished(previous?.torrents, next.torrents)
      if (finishNoticesOn()) announceFinished(finished)
      return next
    },
    select,
    structuralSharing: shareMainData,
    refetchInterval: query => (document.visibilityState === 'hidden' ? BACKGROUND : refreshEvery(query.state.data)),
    // A hidden tab stops asking, except to say when a torrent finishes or to show the speeds in its
    // title. Shown again, it asks at once.
    refetchIntervalInBackground: notices || tabSpeeds,
    refetchOnWindowFocus: 'always',
    // In a hidden tab React Query holds a retry until the tab shows, and the interval with it, so one
    // failed request ended the notices. Failing at once, it's asked again at the next interval.
    retry: failures => failures < 1 && document.visibilityState !== 'hidden',
  })
}

const pickTorrents = (data: MainData) => Object.values(data.torrents)
const pickServerState = (data: MainData) => data.serverState
const pickTrackers = (data: MainData) => data.trackers
const pickSpeeds = (data: MainData) => totalSpeeds(data.torrents)

// In incognito mode the names are stand-ins (see lib/incognito).
const pickDisguised = (data: MainData) => disguiseTorrents(pickTorrents(data))
export function useTorrents() {
  const incognito = useIncognito()
  return useMainData(incognito ? pickDisguised : pickTorrents)
}
// Tells whether a search result is already a torrent in the list, by its real name also in incognito mode.
const pickAddedMatcher = (data: MainData) => addedMatcher(pickTorrents(data))
export const useAddedMatcher = () => useMainData(pickAddedMatcher)
const pickErrored = (data: MainData) => Object.values(data.torrents).filter(torrent => isErrored(torrent.state)).length
export const useErroredCount = () => useMainData(pickErrored)
// Looks a torrent up in the list already fetched, by its hash or, for a hybrid one, its v1 hash, and
// gives the name to show for it.
export function useFindTorrent() {
  const queryClient = useQueryClient()
  return (hash: string): string | undefined => {
    const wanted = hash.toLowerCase()
    const torrents = queryClient.getQueryData<MainData>(MAIN_DATA)?.torrents ?? {}
    const found = Object.values(torrents).find(torrent => torrent.hash === wanted || torrent.infohash_v1 === wanted)
    return found && shownName(found)
  }
}
export const useTransferInfo = () => useMainData(pickServerState)
// Download and upload speed in all, added up from the torrents so it matches the list.
export const useTotalSpeeds = () => useMainData(pickSpeeds)

// True while the list's refreshes fail, apart from a signed-out session, which shows the login form.
export function useConnectionProblem() {
  const { isError, error } = useMainData(pickServerState)
  return isError && !hasStatus(error, 403)
}
// What failed while qBittorrent couldn't be reached is asked for again once it can, as most of it isn't
// refreshed by itself.
export function useRetryAfterProblem() {
  const client = useQueryClient()
  const problem = useConnectionProblem()
  const had = useRef(false)
  useEffect(() => {
    if (had.current && !problem) void client.refetchQueries({ type: 'active', predicate: query => query.state.status === 'error' })
    had.current = problem
  }, [client, problem])
}
export const useTrackerMap = () => useMainData(pickTrackers)

// --- One torrent ---

const perTorrent = <T>(hash: string, part: string, load: () => Promise<T>, refetchInterval: number | false = NORMAL) =>
  ({ queryKey: ['torrent', hash, part], queryFn: load, enabled: !!hash, refetchInterval })

// A finished torrent's files stay as they are, and thousands of them are a lot to ask for every few
// seconds, so that stops until the torrent is unfinished again, as during a recheck. For a while
// after a change it goes on: qBittorrent answers a rename before the files have their new names.
const AFTER_CHANGE = 30_000
export const useTorrentFiles = (hash: string, finished: boolean) => useQuery({
  ...perTorrent(hash, 'files', () => qbitClient.getTorrentFiles(hash)),
  refetchInterval: (query) => (finished && Date.now() - lastChange > AFTER_CHANGE && query.state.data?.every(file => file.progress >= 1 || file.priority === 0) ? false : NORMAL),
})
export const useTorrentTrackers = (hash: string) => useQuery(perTorrent(hash, 'trackers', () => qbitClient.getTorrentTrackers(hash)))
// Each refresh sends back the list it has, so only the peers that changed come again.
const peersQuery = (client: QueryClient, hash: string) =>
  perTorrent(hash, 'peers', () => qbitClient.getTorrentPeers(hash, client.getQueryData<TorrentPeers>(['torrent', hash, 'peers'])))
export function useTorrentPeers(hash: string) {
  const client = useQueryClient()
  return useQuery(peersQuery(client, hash))
}
// The other tabs' lists, fetched soon after the details open, so a first switch to a tab shows them
// at once. Not straight away: going through the list with the details open fetches only where it stops.
export function usePrefetchDetails(hash: string) {
  const client = useQueryClient()
  useEffect(() => {
    const timer = setTimeout(() => {
      void client.prefetchQuery(perTorrent(hash, 'files', () => qbitClient.getTorrentFiles(hash)))
      void client.prefetchQuery(perTorrent(hash, 'trackers', () => qbitClient.getTorrentTrackers(hash)))
      void client.prefetchQuery(peersQuery(client, hash))
    }, 400)
    return () => clearTimeout(timer)
  }, [client, hash])
}

export const useWebSeeds = (hash: string) => useQuery(perTorrent(hash, 'webseeds', () => qbitClient.getWebSeeds(hash), false))

export const useTorrentAvailability = (hash: string, enabled: boolean) =>
  useQuery({ ...perTorrent(hash, 'availability', () => qbitClient.getPieceAvailability(hash)), enabled: enabled && !!hash })

// A finished torrent stops polling once every piece shows as done, and starts again after a recheck.
export const useTorrentPieces = (hash: string, torrentComplete: boolean) => useQuery({
  ...perTorrent(hash, 'pieces', () => qbitClient.getPieceStates(hash)),
  refetchInterval: (query) => (torrentComplete && query.state.data?.every(piece => piece === PIECE_DONE) ? false : NORMAL),
})

// Any torrent action. Afterwards the list, the open details, and the lists an action can change
// are refreshed.
export const useTorrentAction = () =>
  useServerChange(({ work }: Job) => work(), [['torrents'], ['torrent'], ['bannedPeers'], ['categories'], ['tags'], ['trackerIssue']], job => job.failed)

export const usePauseTorrents = () => useServerChange((hashes: string[]) => qbitClient.pauseTorrents(hashes), [['torrents']], t('Failed to pause'))
export const useResumeTorrents = () => useServerChange((hashes: string[]) => qbitClient.resumeTorrents(hashes), [['torrents']], t('Failed to resume'))

// While every transfer is paused (Statistics > Pause all transfers), started torrents wait. The
// returned function says so, with a way to resume them all, and tells whether it did.
export function useSessionPausedWarning() {
  const queryClient = useQueryClient()
  return (): boolean => {
    if (queryClient.getQueryData<MainData>(MAIN_DATA)?.serverState.session_state !== true) return false
    toast.warning(t('All transfers are paused'), {
      description: t('Started torrents wait until transfers are resumed.'),
      duration: 10000,
      action: {
        label: t('Resume all transfers'),
        onClick: () => void qbitClient.resumeSession().then(() => queryClient.invalidateQueries({ queryKey: ['torrents'] }), (error: unknown) => reportFailure(t('Couldn\'t resume transfers'), error)),
      },
    })
    return true
  }
}
export const useDeleteTorrents = () =>
  useServerChange(({ hashes, deleteFiles }: { hashes: string[]; deleteFiles?: boolean }) => qbitClient.deleteTorrents(hashes, deleteFiles), [['torrents']], t('Failed to delete'))

export function useSetFilePriority() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ hash, id, priority }: { hash: string; id: string; priority: number }) => qbitClient.setFilePriority(hash, id, priority),
    onSuccess: (_result, { hash }) => {
      lastChange = Date.now()
      return queryClient.invalidateQueries({ queryKey: ['torrent', hash, 'files'] })
    },
  })
}

// --- Categories, tags, and banned peers ---

export const useCategories = () => useQuery({ queryKey: ['categories'], queryFn: () => qbitClient.getCategories() })
export const useTags = () => useQuery({ queryKey: ['tags'], queryFn: () => qbitClient.getTags() })

export const useBannedPeers = () => useQuery({
  queryKey: ['bannedPeers'],
  queryFn: () => qbitClient.getPreferences(),
  select: (prefs) => parseBannedPeers(prefs.banned_IPs),
})

// Reads the list fresh first, so a ban added elsewhere since the page loaded isn't undone.
export const useUnbanPeer = () => useServerChange(async (ip: string) => {
  const prefs = await qbitClient.getPreferences()
  await qbitClient.setPreferences({ banned_IPs: removeBannedPeer(prefs.banned_IPs, ip) })
}, [['bannedPeers']], t('Failed to unban peer'))

// --- Search ---

// By name: qBittorrent lists them in no order, another one after each restart.
const pluginsByName = (plugins: SearchPlugin[]) => [...plugins].sort((a, b) => compareText(a.fullName || a.name, b.fullName || b.name))
export const useSearchPlugins = (refetchInterval: number | false = false) =>
  useQuery({ queryKey: ['search', 'plugins'], queryFn: () => qbitClient.searchPlugins(), refetchInterval, select: pluginsByName })

export const useSearchPluginAction = () => useServerChange(({ work }: Job) => work(), [['search', 'plugins']], job => job.failed)

// --- RSS ---

// Feeds and articles come in one answer, so they share one query. qBittorrent fetches a feed after it
// has answered the request to, so while one loads it's asked again soon, and otherwise now and then.
const RSS_IDLE = 60_000
const RSS = {
  queryKey: ['rss', 'feeds'],
  queryFn: () => qbitClient.getRSS(),
  refetchInterval: (query: { state: { data?: RSSData } }) => (query.state.data?.feeds.some(feed => feed.isLoading) ? FAST : RSS_IDLE),
}
export const useRSSFeeds = () => useQuery(RSS)
export function useRSSItems(feedUid: string) {
  const select = useCallback((data: RSSData) => (data.articles[feedUid] ?? []).map(article => ({ ...article, description: article.description && plainText(article.description) })), [feedUid])
  return useQuery({ ...RSS, select })
}
export const useRSSRules = () => useQuery({ queryKey: ['rss', 'rules'], queryFn: () => qbitClient.getRSSRules() })
export const useSetRSSRule = () => useServerChange(({ name, rule }: { name: string; rule: RSSRule }) => qbitClient.setRSSRule(name, rule), [['rss', 'rules']])
export const useRemoveRSSRule = () => useServerChange((name: string) => qbitClient.removeRSSRule(name), [['rss', 'rules']])

// --- Logs ---

// After the first fetch only entries newer than the last one held are asked for, and added to it.
// qBittorrent keeps this many of each log and drops older ones; so does the list held here, which
// otherwise would grow for as long as the page stays open.
const LOG_LIMIT = 20_000
export function growingLog<T extends { id: number; timestamp: number }>(client: QueryClient, queryKey: QueryKey, load: (lastKnownId: number) => Promise<T[]>) {
  return async () => {
    const held = client.getQueryData<T[]>(queryKey)
    const last = held?.at(-1)
    if (!held || !last) return load(-1)
    // The newest entry held is asked for again: without it, qBittorrent has restarted and numbers
    // its log from 0, so the whole log is read anew.
    const [same, ...fresh] = await load(last.id - 1)
    if (same?.id !== last.id || same.timestamp !== last.timestamp) return load(-1)
    return fresh.length ? [...held, ...fresh].slice(-LOG_LIMIT) : held
  }
}
export function useLogs(levels: LogLevels) {
  const client = useQueryClient()
  const queryKey = ['logs', 'main', levels]
  return useQuery({ queryKey, queryFn: growingLog(client, queryKey, id => qbitClient.getLogs(levels, id)), refetchInterval: NORMAL })
}
export function usePeerLog(enabled: boolean) {
  const client = useQueryClient()
  const queryKey = ['logs', 'peers']
  return useQuery({ queryKey, queryFn: growingLog(client, queryKey, id => qbitClient.getPeerLog(id)), enabled, refetchInterval: NORMAL })
}
