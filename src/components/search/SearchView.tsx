import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useRemembered } from '@/hooks/useRemembered'
import { Download, Eraser, Loader2, PanelRight, Search, X } from 'lucide-react'
import { Tooltip } from '@/components/ui/tooltip'
import { SelectionBar } from '@/components/torrents/SelectionBar'
import { useSelection } from '@/hooks/useSelection'
import { Button } from '@/components/ui/button'
import { SearchInput } from '@/components/SearchInput'
import { PageHeader } from '@/components/PageHeader'
import { FilterLayout } from '@/components/FilterSidebarParts'
import { useQueryClient } from '@tanstack/react-query'
import { useSearchPlugins } from '@/hooks/useApi'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useSearchJob } from '@/hooks/useSearchJob'
import { confirmAdded, reportFailure, toast } from '@/hooks/use-toast'
import { hasStatus, qbitClient } from '@/lib/api'
import { rememberPlaceForNext } from '@/lib/addDraft'
import type { AddPlace } from '@/lib/addPlace'
import { describeAddResult } from '@/lib/addTorrent'
import { rememberPath } from '@/lib/recentPaths'
import { activeCount, withFilter, type ColumnFilter, type ColumnFilters } from '@/lib/columnFilters'
import { searchFilterTargets } from '@/lib/searchFilters'
import type { SavedSearch } from '@/lib/searchPatterns'
import { readStored, writeStored } from '@/lib/storage'
import type { SearchResult } from '@/types'
import { AddResultsDialog } from './AddResultsDialog'
import { SearchPluginsDialog } from './SearchPluginsDialog'
import { SearchResults } from './SearchResults'
import { isMagnet, resultKey } from '@/lib/searchFilters'
import { SearchSidebar } from './SearchSidebar'
import { EmptyNote } from '@/components/EmptyNote'
import { t } from '@/i18n'
import { withKeys } from '@/lib/shortcutKeys'
import { ROOM_FOR_SIDEBAR } from '@/lib/pageScroll'

// Whether the sidebar was left open beside the results, kept on this device.
const SIDEBAR_KEY = 'qbminimal.searchSidebar'

export function SearchView() {
  const search = useSearchJob()
  const queryClient = useQueryClient()
  const { data: plugins, isError: pluginsFailed } = useSearchPlugins()
  const [pattern, setPatternState] = useState(search.pattern)
  const [category, setCategory] = useState(search.category)
  // Column filters belong to the search shown, so a new search starts without them.
  // Kept while another page shows, as is the open filter sheet (useRemembered).
  const [filtersFor, setFiltersFor] = useRemembered<{ job: number | null; filters: ColumnFilters }>('search.filters', { job: null, filters: {} })
  const filters = filtersFor.job === search.jobId ? filtersFor.filters : {}
  // From the latest filters, so several changes in one click (Clear filters) all count.
  const setFilter = (id: string, filter: ColumnFilter | null) => setFiltersFor(current => ({ job: search.jobId, filters: withFilter(current.job === search.jobId ? current.filters : {}, id, filter) }))
  // The sidebar starts closed. Where it fits beside the results it stays open once opened there; on
  // phones it opens over the page each time.
  const sideBySide = useMediaQuery(ROOM_FOR_SIDEBAR)
  const [sidebarPref, setSidebarPref] = useState(() => readStored(SIDEBAR_KEY))
  const [sheetOpen, setSheetOpen] = useRemembered('search.sheetOpen', false)
  // The results' column, which the phone filter sheet lines up with.
  const [resultsColumn, setResultsColumn] = useState<HTMLDivElement | null>(null)
  const sidebarOpen = sideBySide ? sidebarPref === 'open' : sheetOpen
  const setSidebarOpen = (open: boolean) => {
    if (!sideBySide) return setSheetOpen(open)
    setSidebarPref(open ? 'open' : null)
    writeStored(SIDEBAR_KEY, open ? 'open' : null)
  }
  const [pluginsOpen, setPluginsOpen] = useState(false)
  const [toolbarSlot, setToolbarSlot] = useState<HTMLDivElement | null>(null)
  // The results asked to be added: one from its own button or card, or the ticked ones.
  const [adding, setAdding] = useState<SearchResult[] | null>(null)
  const [addBusy, setAddBusy] = useState(false)
  // Ticked results, kept while another page shows, and only for the search they were ticked in.
  const [shownKeys, setShownKeys] = useState<string[]>([])
  const [shownCount, setShownCount] = useState(0)
  // The same list again keeps the old one, so drawing the results again doesn't start another round.
  const onShown = useCallback((keys: string[], count: number) => {
    setShownCount(count)
    setShownKeys(current => (current.length === keys.length && current.every((key, i) => key === keys[i]) ? current : keys))
  }, [])
  const selection = useSelection(shownKeys, 'search.selected')
  const [selectedFor, setSelectedFor] = useRemembered<number | null>('search.selectedFor', search.jobId ?? null)
  if ((search.jobId ?? null) !== selectedFor) {
    setSelectedFor(search.jobId ?? null)
    if (selection.selected.size) selection.clear()
  }
  // Only the ticked ones a filter still shows, as on the torrent list: the others stay ticked for when
  // they show again, but aren't counted or added meanwhile.
  const selectedResults = useMemo(() => {
    const shown = new Set(shownKeys)
    return search.results.filter(result => selection.selected.has(resultKey(result)) && shown.has(resultKey(result)))
  }, [search.results, selection.selected, shownKeys])
  const resultSelection = useMemo(() => ({
    selected: selection.selected,
    toggle: (key: string, range: boolean) => (range ? selection.extendTo(key) : selection.toggle(key)),
    replace: selection.replace,
    clear: selection.clear,
  }), [selection])
  const [barWidth, setBarWidth] = useState<number>()
  const [barInHeader, setBarInHeader] = useState(false)
  // Esc clears the ticks, as on the torrent list, unless a field or a dialog takes it.
  const hasSelection = selectedResults.length > 0
  const clearSelection = selection.clear
  useEffect(() => {
    if (!hasSelection) return
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (event.key !== 'Escape' || event.defaultPrevented || target?.closest('input, textarea, select, [role="dialog"], [role="menu"]')) return
      clearSelection()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [hasSelection, clearSelection])


  const enabled = (plugins ?? []).filter(plugin => plugin.enabled)
  const setPattern = (text: string) => setPatternState(text)

  // Every enabled plugin searches; the sidebar's plugins narrow the results afterwards.
  const submit = (event: FormEvent) => {
    event.preventDefault()
    // The same button stops a running search, and ignores a click that lands just after it ended.
    if (search.running) void search.cancel()
    else if (pattern.trim() && !search.justEnded()) {
      void search.start(pattern.trim(), 'enabled', category)
      // A touchscreen's keyboard would cover half of the results.
      if (window.matchMedia('(pointer: coarse)').matches) document.getElementById('search-pattern')?.blur()
    }
  }

  // A category is searched in, so picking one runs the search shown again with it.
  const changeCategory = (next: string) => {
    setCategory(next)
    if (!(search.searched || search.isStarting()) || !pattern.trim()) return
    // One still running looks in the category picked before.
    if (search.running) void search.cancel()
    void search.start(pattern.trim(), 'enabled', next)
  }

  // Runs a saved search with its own category, shown in the form and sidebar too.
  const runAgain = (saved: SavedSearch) => {
    setPattern(saved.pattern)
    setCategory(saved.category)
    return search.start(saved.pattern, 'enabled', saved.category)
  }
  // Its text and category show in the form and sidebar, as picking a category searches for that text again.
  // One started in another browser has a text that isn't known here before qBittorrent 5.3.
  const openSaved = (id: number, running: boolean, saved: SavedSearch | undefined) => {
    setPattern(saved?.pattern ?? '')
    setCategory(saved?.category ?? 'all')
    search.open(id, running, saved)
  }
  const targets = useMemo(() => searchFilterTargets(search.results), [search.results])
  const pluginCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const result of search.results) if (result.engineName) counts.set(result.engineName, (counts.get(result.engineName) ?? 0) + 1)
    return counts
  }, [search.results])
  const narrowed = category !== 'all' || activeCount(filters) > 0
  const sidebarLabel = narrowed ? t('Filters (on)') : t('Filters')


  // Each one as qBittorrent's own search does: the plugin fetches the .torrent itself when it
  // can, for sites that need its login. Added one after another; those that fail are told.
  // With a folder or category chosen it goes through torrents/add, which hands it to the plugin.
  const add = async (results: SearchResult[], place: AddPlace | null) => {
    setAddBusy(true)
    const refused: SearchResult[] = []
    let reason: string | undefined
    for (const result of results) {
      try {
        const { savePath = '', category = '' } = place ?? {}
        if (result.engineName && !savePath && !category) await qbitClient.downloadSearchTorrent(result.fileUrl, result.engineName)
        else {
          const downloader = isMagnet(result.fileUrl) ? undefined : result.engineName
          const answer = describeAddResult(await qbitClient.addTorrentUrl(result.fileUrl, { savePath, category, downloader }), 1)
          if (!answer.ok) throw new Error(answer.message)
        }
      } catch (error) {
        refused.push(result)
        reason = hasStatus(error, 409) ? t('qBittorrent rejected it. It may already be in your list, or the link may be invalid.') : error instanceof Error ? error.message : undefined
      }
    }
    setAddBusy(false)
    const failed = refused.length
    const added = results.length - failed
    if (added && place) {
      rememberPlaceForNext(place)
      rememberPath(place.savePath)
    }
    if (added) confirmAdded(added === 1 ? t('Added to qBittorrent') : t('{count} torrents added to qBittorrent', { count: added }), added)
    if (failed) toast.error(failed === 1 ? t('Couldn\'t add the torrent') : t('Couldn\'t add {count} torrents', { count: failed }), { description: reason })
    if (!failed) {
      // Unless it was closed while qBittorrent answered, and asks about another result by now.
      setAdding(current => (current === results ? null : current))
      // Only those added: others may be ticked by then.
      selection.remove(results.map(resultKey))
    } else if (added) {
      // The dialog stays for another try with only those that failed: the others are in already.
      setAdding(current => (current === results || !current ? refused : current))
      selection.remove(results.filter(result => !refused.includes(result)).map(resultKey))
    }
  }

  const selectionBar = (inHeader: boolean, centered: boolean) => selectedResults.length > 0 && (
    <SelectionBar
      label={t('Selected results')}
      inHeader={inHeader}
      centered={centered}
      onWidth={setBarWidth}
      onPlace={setBarInHeader}
      count={selectedResults.length}
      total={shownKeys.length}
      trailing={(
        <>
          <Tooltip label={t('Add')}>
            <Button variant="ghost" size="icon" tone="blue" className="size-8 shrink-0" aria-label={t('Add')} onClick={() => setAdding(selectedResults)}><Download className="size-4" /></Button>
          </Tooltip>
          <Tooltip label={`${t('Clear selection')} (Esc)`}>
            <Button variant="ghost" size="icon" className="size-8 shrink-0" aria-label={t('Clear selection')} onClick={selection.clear}><X className="size-4" /></Button>
          </Tooltip>
        </>
      )}
    />
  )

  const sidebar = (
    <SearchSidebar
      activeId={search.jobId}
      running={search.running}
      onOpen={openSaved}
      onRun={runAgain}
      onStop={(id) => void (id === search.jobId ? search.cancel() : qbitClient.stopSearch(id).then(() => queryClient.invalidateQueries({ queryKey: ['search', 'status'] }), (e) => reportFailure(t('Couldn\'t stop the search in qBittorrent'), e)))}
      onCleared={search.close}
      plugins={enabled}
      pluginsNote={plugins ? null : pluginsFailed ? t('Couldn\'t load plugins') : t('Loading...')}
      pluginCounts={pluginCounts}
      category={category}
      onCategoryChange={changeCategory}
      onManagePlugins={() => setPluginsOpen(true)}
      targets={targets}
      filters={filters}
      onFilterChange={setFilter}
      shownCount={Math.min(shownCount, search.results.length)}
      foundCount={search.results.length}
      loaded={search.loaded}
    />
  )

  return (
    // In the frame (wide screens) the page fills the window: the search field stays, only the
    // results scroll, and the sidebar beside them on its own. Phones scroll the whole page.
    <div className="flex flex-col gap-4 frame:h-full">
      {/* The results put their filter, columns and view buttons here, as the torrent list does,
          shown before a search too so the view can be picked first. */}
      {/* The results put their columns and view buttons here, as the torrent list does, shown before
          a search too so the view can be picked first. The sidebar button comes last. */}
      <PageHeader
        title={t('Search')}
        middle={selectionBar}
        middleWidth={barWidth}
        actions={(
          <>
            <div ref={setToolbarSlot} className="flex items-center gap-1" />
            <Button variant={sidebarOpen ? 'open' : 'outline'} size="icon" className="relative size-8" aria-label={sidebarLabel} title={withKeys(sidebarLabel, 'F')} data-key="f" aria-expanded={sidebarOpen} aria-controls="search-sidebar" onClick={() => setSidebarOpen(!sidebarOpen)}>
              <PanelRight className="size-4" />
              {narrowed && <span aria-hidden className="absolute -end-0.5 -top-0.5 size-2.5 rounded-full bg-primary ring-2 ring-background" />}
            </Button>
          </>
        )}
      />

      {/* A short field: the plugins and category are in the sidebar. Above it, so the sidebar
          starts where the results do. */}
      <form onSubmit={submit} className="flex max-w-xl shrink-0 items-center gap-2 max-sm:-mx-2">
        <SearchInput id="search-pattern" aria-label={t('Search for')} placeholder={t('Search')} title={withKeys(t('Search'), 'S')} data-key="s" value={pattern} onValueChange={setPattern} required={!search.running} className="min-w-0 flex-1" />
        {/* While searching, the spinner turns into a stop button under the pointer. It stops the
            search even with the field emptied: the field is only required to start one. */}
        <Button type="submit" size="icon" className="group rounded-full" aria-label={search.running ? t('Stop search') : t('Search')} title={search.running ? t('Stop search') : t('Search')}>
          {search.running ? (
            <>
              <Loader2 className="size-4 animate-spin group-hover:hidden group-focus-visible:hidden" />
              <X className="hidden size-4 group-hover:block group-focus-visible:block" />
            </>
          ) : <Search className="size-4" />}
        </Button>
        {/* Takes the results and the text away, stopping a search still running, ready for the
            next search. Always there, so the field keeps its width; greyed out with nothing to clear. */}
        <Button type="button" variant="outline" size="icon" disabled={!search.searched} aria-label={t('Clear results')} title={t('Clear results')} onClick={() => { if (search.running) void search.cancel(); search.close(); setPattern(''); document.getElementById('search-pattern')?.focus() }}>
          <Eraser className="size-4" />
        </Button>
      </form>

      {/* Beside the results where it fits, over them on phones, as on the torrent list. */}
      <FilterLayout sideBySide={sideBySide} open={sidebarOpen} sheetOpen={sheetOpen} onSheetOpenChange={setSheetOpen} column={resultsColumn} sidebar={sidebar}>
        <div ref={setResultsColumn} className="flex min-w-0 flex-1 flex-col gap-4 frame:min-h-0">
          <SearchResults searchId={search.jobId ?? null} results={search.results} onAdd={(result) => setAdding([result])} onSearchText={(text) => { setPattern(text); document.getElementById('search-pattern')?.focus() }} toolbarSlot={toolbarSlot} filters={filters} onFilterChange={setFilter} selection={resultSelection} onShown={onShown} />
          {search.results.length === 0 && search.searched && !search.running && <p className="py-8 text-center text-sm text-muted-foreground">{search.failed ? t('Couldn\'t load the results') : search.loaded ? t('Nothing found') : t('Loading...')}</p>}
          {/* Before the first search: what it does, or what it still needs. */}
          {!search.searched && plugins && (
            <EmptyNote text={enabled.length ? t('Searches all your plugins at once. The results show here.') : plugins.length ? t('Every search plugin is turned off. Turn one on under Manage plugins.') : t('No search plugins are installed. Add one under Manage plugins.')}>
              {!enabled.length && <Button type="button" variant="outline" size="sm" onClick={() => setPluginsOpen(true)}>{t('Manage plugins')}</Button>}
            </EmptyNote>
          )}
          {/* Room for the selection bar above the tab bar, so it never covers the last card. */}
          {hasSelection && !barInHeader && <div aria-hidden className="h-10 shrink-0 wide:hidden" />}
        </div>
      </FilterLayout>

      <SearchPluginsDialog open={pluginsOpen} onOpenChange={setPluginsOpen} />

      <AddResultsDialog adding={adding} busy={addBusy} onClose={() => setAdding(null)} onAdd={(results, place) => void add(results, place)} />
    </div>
  )
}
