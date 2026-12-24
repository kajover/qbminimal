import { PanelRight, Plus, Search } from 'lucide-react'
import { SortMenu } from './DetailsSort'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ViewSwitch } from '@/components/ViewSwitch'
import { SearchInput } from '@/components/SearchInput'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { Button } from '@/components/ui/button'
import type { TorrentList } from '@/hooks/useTorrentList'
import type { SortField } from '@/lib/listSettings'
import { DEFAULT_COLUMN_LAYOUT, getColumn, isDefaultLayout, torrentColumnChoices, type ColumnLayout } from '@/lib/torrentColumns'
import { ColumnsMenu } from '@/components/ColumnMenuItems'
import { t } from '@/i18n'
import { withKeys } from '@/lib/shortcutKeys'
import { ROOM_FOR_HEADER_SEARCH } from '@/lib/pageScroll'

// What a card shows, or matters most, for sorting cards. The table sorts from its headers.
const CARD_SORTS: SortField[] = ['priority', 'name', 'state', 'progress', 'size', 'dlspeed', 'upspeed', 'eta', 'ratio', 'num_seeds', 'num_leechs', 'added_on', 'completion_on', 'category']

interface TorrentToolbarProps {
  list: TorrentList
  filtersOpen: boolean
  onToggleFilters: () => void
  // The search field under the header on phones, opened from its button.
  searchOpen: boolean
  onSearchOpenChange: (open: boolean) => void
  columns: ColumnLayout
  onColumnsChange: (layout: ColumnLayout) => void
  onAdd: () => void
}

// Opens the add form over the list, without leaving it.
export function AddTorrentButton({ onAdd }: { onAdd: () => void }) {
  return (
    <Button variant="outline" size="icon" className="size-8" aria-label={t('Add torrents')} title={withKeys(t('Add torrents'), 'N')} onClick={onAdd}>
      <Plus className="size-4" />
    </Button>
  )
}

// The quick search field: in the header on wide screens, and on phones in the page under it,
// opened from a button first in the row. The search stays while the field is closed, marked by a
// dot. Esc empties it. Typing searches after a short pause, Enter at once. Wildcards like *.mkv work.
export function QuickSearchField({ list, wide, onClose }: { list: TorrentList; wide: boolean; onClose?: () => void }) {
  // What's typed lives here, so each key redraws the field, not the whole list. It starts from the
  // search each time the field opens: closing the field applies what's typed (below), so a draft
  // kept from before could only be one Esc or Clear filters has emptied since.
  const [draft, setDraft] = useState(list.query)
  const { query, setQuery } = list
  // Follows the search when something else changes it, as Clear filters does.
  const [seen, setSeen] = useState(query)
  if (query !== seen) {
    setSeen(query)
    if (query !== draft) setDraft(query)
  }
  // The draft becomes the search after a pause in typing.
  useEffect(() => {
    if (draft === query) return
    const timer = setTimeout(() => setQuery(draft), 500)
    return () => clearTimeout(timer)
  }, [draft, query, setQuery])
  // Closing the field (phones) applies what's typed rather than dropping it.
  const latest = useRef({ draft, query, setQuery })
  useLayoutEffect(() => { latest.current = { draft, query, setQuery } })
  useEffect(() => () => {
    const { draft, query, setQuery } = latest.current
    if (draft !== query) setQuery(draft)
  }, [])
  const empty = () => {
    // Esc closes the field before it's drawn empty.
    latest.current = { draft: '', query: '', setQuery }
    setDraft('')
    setQuery('')
  }
  return (
    <SearchInput
      id="torrent-search"
      autoFocus={!wide}
      aria-label={t('Search')}
      placeholder={t('Search')}
      title={`${withKeys(t('Search'), 'S')}\n\n${t('Finds torrents containing every word in the name, category, tags, or tracker. Use * to match any text and ? for a single character (e.g. *file?.mkv finds myfile1.mkv).')}`}
      value={draft}
      onValueChange={(text) => (text ? setDraft(text) : empty())}
      onKeyDown={(e) => {
        if (e.key === 'Enter') setQuery(draft)
        if (e.key === 'Escape') { empty(); onClose?.() }
      }}
      // On phones as wide as the list below it.
      className={wide ? 'w-56 min-w-24 shrink' : 'max-sm:-mx-2 max-sm:w-auto'}
      inputClassName="h-8"
    />
  )
}

function QuickSearch({ list, open, onOpenChange }: { list: TorrentList; open: boolean; onOpenChange: (open: boolean) => void }) {
  // In the header wherever it fits beside the buttons.
  const roomy = useMediaQuery(ROOM_FOR_HEADER_SEARCH)
  if (roomy) return <QuickSearchField list={list} wide />
  return (
    <Button variant={open ? 'open' : 'outline'} size="icon" className="relative size-8" aria-label={t('Search')} title={withKeys(t('Search'), 'S')} aria-expanded={open} aria-controls="torrent-search" onClick={() => onOpenChange(!open)}>
      <Search className="size-4" />
      {list.searched && <span aria-hidden className="absolute -end-0.5 -top-0.5 size-2.5 rounded-full bg-primary ring-2 ring-background" />}
    </Button>
  )
}

export function TorrentToolbar({ list, filtersOpen, onToggleFilters, searchOpen, onSearchOpenChange, columns, onColumnsChange, onAdd }: TorrentToolbarProps) {
  // The default order, by queue position, isn't marked in the sort menu until it's picked.
  const defaultSort = !list.sortShown
  return (
    <>
      <QuickSearch list={list} open={searchOpen} onOpenChange={onSearchOpenChange} />
      <AddTorrentButton onAdd={onAdd} />

      {list.showTable ? (
        <ColumnsMenu columns={torrentColumnChoices(columns, onColumnsChange)} isDefault={isDefaultLayout(columns) && defaultSort} onReset={() => { onColumnsChange(DEFAULT_COLUMN_LAYOUT); list.resetSort() }} />
      ) : (
        // Back to the default, newest first, from the menu's last item.
        <SortMenu
          large
          fields={CARD_SORTS.map(field => [field, getColumn(field).label] as const)}
          sort={{ field: list.sort.field, descending: list.sort.direction === 'desc' }}
          onSort={list.sortBy}
          onReset={list.resetSort}
          isDefault={defaultSort}
          marked={!defaultSort}
        />
      )}

      <ViewSwitch shown={list.shown} onNext={list.switchView} />
      {/* Last, at the edge where the filter sidebar opens. */}
      <Button variant={filtersOpen ? 'open' : 'outline'} size="icon" className="relative size-8" aria-label={list.narrowed ? t('Filters (on)') : t('Filters')} title={withKeys(list.narrowed ? t('Filters (on)') : t('Filters'), 'F')} aria-expanded={filtersOpen} aria-controls="torrent-filters" onClick={onToggleFilters}>
        {/* Opens the filter sidebar. */}
        <PanelRight className="size-4" />
        {/* A dot while any filter hides torrents, as the chips above the list may be out of view. */}
        {list.narrowed && <span aria-hidden className="absolute -end-0.5 -top-0.5 size-2.5 rounded-full bg-primary ring-2 ring-background" />}
      </Button>
    </>
  )
}
