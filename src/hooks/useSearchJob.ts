import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast, reportFailure } from '@/hooks/use-toast'
import { hasStatus, qbitClient } from '@/lib/api'
import { forgetSearches, keepSearchesOn, readSavedSearches, rememberSearch, type SavedSearch } from '@/lib/searchPatterns'
import { withoutRepeats } from '@/lib/searchFilters'
import { t } from '@/i18n'

// Searches longer than this are stopped, keeping what they found.
const TIME_LIMIT_MS = 60_000
// A click this soon after a search ends was meant to stop it, not to search again: as long as a
// double click, so a new search can start right after stopping one.
const STOP_GRACE_MS = 400

interface Job {
  id: number
  running: boolean
  startedAt: number
}

// The search shown, with its text and category, kept while the app is open so it's still there
// after going to another page and back. When each search began, so one opened again while running
// keeps its time limit.
let shown: { job: Job; pattern: string; category: string } | null = null
const startTimes = new Map<number, number>()
// The latest search asked for, and whether qBittorrent has yet to answer. An earlier one still on its
// way then no longer counts.
let lastStart = 0
let starting = false
// Signing out forgets the search shown, its text and its results, as do tests, which each start
// without one.
export const forgetShownSearch = () => { shown = null; startTimes.clear(); lastStart++; starting = false }

// Runs a qBittorrent search: starts it and polls its results every second until it finishes or
// times out. Plugin errors aren't repeated here: qBittorrent writes them to its log.
export function useSearchJob() {
  const queryClient = useQueryClient()
  const [job, setJobState] = useState<Job | null>(() => shown?.job ?? null)
  const setJob = (next: Job | null, text?: { pattern: string; category: string }) => {
    shown = next ? { job: next, pattern: text?.pattern ?? shown?.pattern ?? '', category: text?.category ?? shown?.category ?? 'all' } : null
    setJobState(next)
  }
  const endedAt = useRef(0)

  // Not when another search is shown by now, or none: an answer still on its way mustn't bring this
  // one back.
  const finish = (current: Job) => {
    if (shown?.job.id !== current.id) return
    endedAt.current = Date.now()
    setJob({ ...current, running: false })
    void queryClient.invalidateQueries({ queryKey: ['search', 'status'] })
  }

  const results = useQuery({
    queryKey: ['search', 'results', job?.id],
    enabled: !!job,
    refetchInterval: job?.running ? 1000 : false,
    // Asked for again whenever a search is opened: one left running may have found more since.
    staleTime: 0,
    // Opening a saved search keeps the results shown until its own arrive, so the table doesn't
    // empty for a moment. A new search starts empty.
    placeholderData: (previous) => (job && !job.running ? previous : undefined),
    queryFn: async () => {
      const current = job!
      const data = await qbitClient.getSearchResults(current.id).catch((error: unknown) => {
        // qBittorrent no longer has this search, as when another browser started one in its place.
        if (hasStatus(error, 404)) finish(current)
        throw error
      })
      if (current.running) {
        if (data.status === 'Stopped' || data.status === 'Completed') {
          finish(current)
        } else if (Date.now() - current.startedAt > TIME_LIMIT_MS) {
          await qbitClient.stopSearch(current.id).catch(() => undefined)
          if (shown?.job.id === current.id) toast.warning(t('The search ran for a minute, so it was stopped. These are the results so far.'))
          finish(current)
          // What it found since the answer above.
          const last = await qbitClient.getSearchResults(current.id).catch(() => data)
          return withoutRepeats(last.results ?? [])
        }
      }
      return withoutRepeats(data.results ?? [])
    },
  })

  // With saved searches turned off, only the newest search stays in qBittorrent.
  const deleteOthers = async (keep: number) => {
    const others = (await qbitClient.getSearchStatus().catch(() => [])).map(search => search.id).filter(id => id !== keep)
    await Promise.allSettled(others.map(id => qbitClient.deleteSearch(id)))
    // Also drops texts kept from searches qBittorrent no longer has.
    forgetSearches(Object.keys(readSavedSearches()).map(Number).filter(id => id !== keep))
    void queryClient.invalidateQueries({ queryKey: ['search', 'status'] })
  }

  // With saved searches kept, the same search again (same text, plugins and category) replaces the
  // earlier one, as Run again does, so the list doesn't fill up with it.
  const deleteSame = async (keep: number, search: SavedSearch) => {
    const same = Object.entries(readSavedSearches())
      .filter(([id, saved]) => Number(id) !== keep && saved.pattern === search.pattern && saved.plugins === search.plugins && saved.category === search.category)
      .map(([id]) => Number(id))
    if (!same.length) return
    const outcomes = await Promise.allSettled(same.map(id => qbitClient.deleteSearch(id)))
    forgetSearches(same.filter((_, i) => outcomes[i].status === 'fulfilled'))
    void queryClient.invalidateQueries({ queryKey: ['search', 'status'] })
  }

  // Says whether the search started.
  const start = async (pattern: string, plugins: string, category: string) => {
    const turn = ++lastStart
    starting = true
    try {
      return await begin(turn, pattern, plugins, category)
    } finally {
      if (turn === lastStart) starting = false
    }
  }
  const begin = async (turn: number, pattern: string, plugins: string, category: string) => {
    // Checked first only to explain a search that can't find anything.
    const installed = await qbitClient.searchPlugins().catch(() => null)
    if (turn !== lastStart) return false
    if (installed && !installed.some(plugin => plugin.enabled)) {
      toast.error(installed.length ? t('Every search plugin is turned off. Turn one on under Manage plugins.') : t('No search plugins are installed. Add one under Manage plugins.'))
      return false
    }
    try {
      const { id } = await qbitClient.startSearch(pattern, plugins, category)
      if (turn !== lastStart) {
        void qbitClient.deleteSearch(id).catch(() => undefined)
        return false
      }
      rememberSearch(id, { pattern, plugins, category })
      startTimes.set(id, Date.now())
      setJob({ id, running: true, startedAt: Date.now() }, { pattern, category })
      // Done before saying it started, so Run again sees which searches are left.
      await (keepSearchesOn() ? deleteSame(id, { pattern, plugins, category }) : deleteOthers(id))
      void queryClient.invalidateQueries({ queryKey: ['search', 'status'] })
      return true
    } catch (error) {
      reportFailure(t('Search failed.'), error)
      return false
    }
  }

  // Stopping shows at once on the button, so there's no notification, and a new search can start
  // right away.
  const cancel = async () => {
    if (!job?.running) return
    endedAt.current = Date.now()
    setJob({ ...job, running: false })
    try {
      await qbitClient.stopSearch(job.id)
      // What it found since the last look.
      void queryClient.invalidateQueries({ queryKey: ['search', 'results', job.id] })
      void queryClient.invalidateQueries({ queryKey: ['search', 'status'] })
    } catch (e) {
      reportFailure(t('Couldn\'t stop the search in qBittorrent'), e)
    }
  }

  // Shows the results of a search qBittorrent still holds. One still running is followed again until
  // it ends; another search left running carries on in qBittorrent meanwhile.
  const open = (id: number, running: boolean, saved: SavedSearch | undefined) => {
    setJob({ id, running, startedAt: startTimes.get(id) ?? Date.now() }, { pattern: saved?.pattern ?? '', category: saved?.category ?? 'all' })
  }
  // Clears the results, for when their search was deleted or the Clear button was used.
  // With the ids deleted, only if the search shown is one of them: another may have been started since.
  const close = (deleted?: number[]) => {
    if (!deleted || (shown && deleted.includes(shown.job.id))) setJob(null)
  }

  return {
    jobId: job?.id ?? null,
    // The text and category of the search shown when the page opened, for its form.
    pattern: shown?.pattern ?? '',
    category: shown?.category ?? 'all',
    running: !!job?.running,
    searched: !!job,
    results: results.data ?? [],
    // Whether its results have arrived, or couldn't be loaded.
    loaded: !!results.data && !results.isPlaceholderData,
    failed: results.isError && !results.data,
    start,
    cancel,
    open,
    close,
    isStarting: () => starting,
    justEnded: () => Date.now() - endedAt.current < STOP_GRACE_MS,
  }
}
