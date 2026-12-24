import { foldCase, sortNames } from '@/lib/collate'
import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Activity, Bookmark, Filter, RefreshCw, CircleOff, Eye, EyeOff, Folder, FolderPlus, FolderX, Globe, Pause, Pencil, Play, Plus, Tag, Tags, Trash2, Zap, type LucideIcon } from 'lucide-react'
import { FilterItem, NothingMatches, Section, countOfAll, SidebarHeader } from '@/components/FilterSidebarParts'
import { useSidebarSections } from '@/hooks/useSidebarSections'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AddFilterButton, ColumnFilterChips, type FilterTarget } from '@/components/ColumnFilters'
import { activeCount } from '@/lib/columnFilters'
import { isStartable, isStoppedState } from '@/lib/torrentState'
import { useApiFeature, useCategories, useTorrentAction, useTrackerMap } from '@/hooks/useApi'
import { toast } from '@/hooks/use-toast'
import { qbitClient } from '@/lib/api'
import { readStored, writeStored } from '@/lib/storage'
import { renameCategory, renameTag } from '@/lib/renameLabels'
import { getTrackerHost, choiceState, chosenCount, parseTags, renameChoice, STATUS_FILTERS, TRACKER_STATUSES, TRACKERLESS, UNCATEGORIZED, UNTAGGED, type FilterList, type StatusFilter } from '@/lib/torrentFilters'
import { cn } from '@/lib/utils'
import { STATUS_ICONS } from '@/lib/stateIcons'
import type { TorrentList } from '@/hooks/useTorrentList'
import { useWhileShown } from '@/hooks/useWhileShown'
import { loadFilterViews, saveFilterViews, sameFilters, upsertView, type FilterView } from '@/lib/filterViews'
import type { Torrent, TorrentCategory } from '@/types'
import { SaveViewButton } from './FilterViews'
import { selectClass, ShareLimitDetails, ShareModeOptions } from './ShareLimitsForm'
import { categoryLimitForm, incompleteFolder, type CategoryExtras, type IncompleteFolder } from '@/lib/categoryOptions'
import { parseShareLimits, type ShareLimitMode } from '@/lib/shareLimits'
import { t } from '@/i18n'

// The names of the "none" choices, shown first in their sections.
const choiceLabel = (value: string) =>
  value === UNCATEGORIZED ? t('Uncategorized') : value === UNTAGGED ? t('Untagged') : value === TRACKERLESS ? t('No tracker') : value


interface Choice { value: string; label: string; icon: LucideIcon; count: number }

// The choices of one list, in the order the sidebar shows them: the "none" choice first, then
// the names. The table's column titles offer the same ones.
function choicesFor(key: FilterList, list: TorrentList, categories: Record<string, TorrentCategory>, tags: string[]): Choice[] {
  const { counts, trackerHosts } = list
  const named = (value: string, icon: LucideIcon, count: number): Choice => ({ value, label: choiceLabel(value), icon, count })
  // A picked name that's gone since (deleted elsewhere, or its last torrent) stays, to be let go again.
  const picked = [...list.filters[key] as string[], ...list.filters.excluded?.[key] ?? []].filter(value => !value.startsWith('\u0000'))
  const sorted = (names: string[]) => sortNames(new Set([...names, ...picked]))
  switch (key) {
    case 'statuses': return STATUS_FILTERS.filter(({ value }) => counts.trackerStatesKnown || !TRACKER_STATUSES.has(value) || choiceState(list.filters, 'statuses', value)).map(({ value, label }) => ({ value, label, icon: STATUS_ICONS[value], count: counts.status[value] }))
    case 'categories': return [named(UNCATEGORIZED, FolderX, counts.category[UNCATEGORIZED] ?? 0), ...sorted(Object.keys(categories)).map(name => named(name, Folder, counts.category[name] ?? 0))]
    case 'tags': return [named(UNTAGGED, CircleOff, counts.tag[UNTAGGED] ?? 0), ...sorted(tags).map(name => named(name, Tag, counts.tag[name] ?? 0))]
    case 'trackers': return [named(TRACKERLESS, CircleOff, counts.trackerless), ...[...new Set([...trackerHosts, ...picked])].map(host => named(host, Globe, counts.tracker[host] ?? 0))]
  }
}

// Their counts follow the speeds and change with nearly every refresh, so they don't slide.
const RESTLESS: ReadonlySet<string> = new Set<StatusFilter>(['active', 'inactive', 'stalled', 'stalledUploading', 'stalledDownloading'])

function ChoiceItem({ list, listKey, choice, menu }: { list: TorrentList; listKey: FilterList; choice: Choice; menu?: ReactNode }) {
  const state = choiceState(list.filters, listKey, choice.value)
  return (
    <FilterItem
      icon={choice.icon} label={choice.label} muted={choice.value.startsWith('\u0000')} count={choice.count} slides={listKey !== 'statuses' || !RESTLESS.has(choice.value)} checked={state === 'in'} excluded={state === 'out'}
      onToggle={(e) => (e.ctrlKey || e.metaKey ? list.excludeFilter(listKey, choice.value) : list.toggleFilter(listKey, choice.value))}
      onExclude={() => list.excludeFilter(listKey, choice.value)}
      menu={menu}
    />
  )
}

// How the sidebar's tick boxes work, on the titles of the sections that have them.
const EXCLUDE_HINT = () => t('Click to show only these. Ctrl or ⌘ and click, or hold, to hide them.')

// One list's tick boxes on their own, for the popup of a table column the sidebar covers. Ticking
// one here ticks it in the sidebar too: it's the same filter.
export function FilterChoices({ list, listKey, categories, tags }: { list: TorrentList; listKey: FilterList; categories: Record<string, TorrentCategory>; tags: string[] }) {
  return (
    <ul className="max-h-80 space-y-px overflow-y-auto">
      {choicesFor(listKey, list, categories, tags).map(choice => <ChoiceItem key={choice.value} list={list} listKey={listKey} choice={choice} />)}
    </ul>
  )
}

// Sections folded away stay folded on this device. Trackers start folded, as there can be many;
// so do sections folded under the key earlier versions used.
const FOLDED_KEY = 'qbminimal.sidebarFolded'
const OLD_FOLDED_KEY = 'qbminimal.filterSections'
const initialFolded = (): string[] => {
  try {
    const parsed: unknown = JSON.parse(readStored(OLD_FOLDED_KEY) ?? '[]')
    const ids = Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []
    return ids.includes('trackers') ? ids : [...ids, 'trackers']
  } catch {
    return ['trackers']
  }
}

// Statuses no torrent has are left out unless asked for, as there are many.
const EMPTY_STATUSES_KEY = 'qbminimal.showEmptyStatuses'

type Prompt =
  | { kind: 'newCategory'; parent?: string }
  | { kind: 'editCategory'; name: string; category?: TorrentCategory }
  | { kind: 'deleteCategory'; name: string }
  | { kind: 'deleteUnusedCategories'; names: string[] }
  | { kind: 'deleteUnusedTags'; names: string[] }
  | { kind: 'removeTracker'; host: string; count: number }
  | { kind: 'newTags' }
  | { kind: 'editTag'; name: string }
  | { kind: 'deleteTag'; name: string }
  | { kind: 'renameView'; name: string }
  | { kind: 'deleteView'; name: string }

interface PromptDialogProps {
  prompt: Prompt | null
  onClose: () => void
  // Every torrent, to move them when a category or tag is renamed.
  torrents: readonly Torrent[]
  // The names already taken, which a new or renamed one can't use.
  taken: { categories: string[]; tags: string[] }
  onDeleted: (list: FilterList, values: string[]) => void
  onRenamed: (list: FilterList, from: string, to: string) => void
  onRenameView: (from: string, to: string) => void
  onDeleteView: (name: string) => void
}

const CATEGORY_REMOVAL_WARNINGS: Record<string, string> = {
  get Remove() { return t('qBittorrent will remove torrents in this category without asking once they reach a limit, or right away if they\'re already past one. Their files are kept.') },
  get RemoveWithContent() { return t('qBittorrent will remove torrents in this category and permanently delete their files without asking once they reach a limit, or right away if they\'re already past one.') },
}

// Creating, editing, renaming and deleting categories, tags and views, one small dialog at a time.
function PromptDialog({ prompt, onClose, torrents, taken, onDeleted, onRenamed, onRenameView, onDeleteView }: PromptDialogProps) {
  const action = useTorrentAction()
  const whileShown = useWhileShown()
  const { data: trackerMap } = useTrackerMap()
  const { data: allCategories } = useCategories()
  const [name, setName] = useState(prompt && 'name' in prompt ? prompt.name : prompt?.kind === 'newCategory' && prompt.parent ? `${prompt.parent}/` : '')
  // A category's settings, from the one being edited.
  const editing = prompt?.kind === 'editCategory' ? prompt.category : undefined
  const [path, setPath] = useState(editing?.savePath ?? '')
  const takesUnchanged = useApiFeature('unchangedCategory')
  const [folder, setFolder] = useState(() => incompleteFolder(editing))
  const [limits, setLimits] = useState(() => categoryLimitForm(editing))
  const limitsSupported = useApiFeature('categoryShareLimits')
  const run = (work: () => Promise<unknown>, failed: string, done: string, after?: () => void) =>
    action.mutateAsync({ work, failed }).then(() => { toast.success(done); after?.(); whileShown(onClose) }, () => undefined)
  // The new name a rename from this dialog has begun with. When it stopped halfway, the name is
  // there already, and saving again finishes the rename.
  const begun = useRef<string | null>(null)
  // Only a tag or view can change just its case: a category's folder would be the same one on some disks.
  const clash = (list: string[], from?: string, caseOnly = false) => {
    const wanted = name.trim()
    return wanted !== from && wanted !== begun.current && list.some(existing => !(caseOnly && existing === from) && existing.toLowerCase() === wanted.toLowerCase())
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!prompt) return
    const wanted = name.trim()
    if (prompt.kind === 'newCategory' || prompt.kind === 'editCategory') {
      if (!wanted) return void toast.error(t('Enter a category name'))
      const from = prompt.kind === 'editCategory' ? prompt.name : undefined
      if (clash(taken.categories, from)) return void toast.error(t('There is already a category called {name}', { name: wanted }))
      const extras: CategoryExtras = { ...folder }
      if (limitsSupported) {
        const parsed = parseShareLimits(limits)
        if (!parsed) return void toast.error(t('Check the seeding limits'), { description: t('Use 0 or higher, with whole minutes. Leave a box blank for no limit.') })
        extras.limits = parsed
      }
      if (!from) void run(() => qbitClient.createCategory(wanted, path.trim(), extras), t('Failed to create category'), t('Category created'))
      // qBittorrent before 5.2 refuses to save a category that didn't change.
      else if (wanted === from) void run(async () => (takesUnchanged || path.trim() !== (editing?.savePath ?? '') || JSON.stringify(folder) !== JSON.stringify(incompleteFolder(editing))) && qbitClient.editCategory(from, path.trim(), extras), t('Failed to change category'), t('Category saved'))
      // qBittorrent deletes the old category's subcategories with it, the new one among them.
      else if (wanted.startsWith(`${from}/`)) return void toast.error(t('A category can\'t move into its own subcategory'))
      // Its subcategories move along, which needs them loaded.
      else if (!allCategories) return void toast.error(t('Categories are still loading. Try again in a moment.'))
      else void run(() => renameCategory(qbitClient, torrents, from, wanted, path.trim(), extras, allCategories, () => { begun.current = wanted }), t('Failed to change category'), t('Category saved'), () => onRenamed('categories', from, wanted))
    } else if (prompt.kind === 'newTags') {
      const tags = parseTags(name)
      if (!tags.length) return void toast.error(t('Enter at least one tag'))
      void run(() => qbitClient.createTags(tags), t('Failed to create tags'), tags.length === 1 ? t('Tag created') : t('Tags created'))
    } else if (prompt.kind === 'editTag') {
      if (!wanted || wanted.includes(',')) return void toast.error(t('Enter at least one tag'))
      if (wanted === prompt.name) return onClose()
      if (clash(taken.tags, prompt.name, true)) return void toast.error(t('There is already a tag called {name}', { name: wanted }))
      void run(() => { begun.current = wanted; return renameTag(qbitClient, torrents, prompt.name, wanted) }, t('Failed to rename tag'), t('Tag renamed'), () => onRenamed('tags', prompt.name, wanted))
    } else if (prompt.kind === 'renameView') {
      if (!wanted) return
      // The stored ones: another tab may have saved some since.
      if (clash(loadFilterViews().map(view => view.name), prompt.name, true)) return void toast.error(t('There is already a view called {name}', { name: wanted }))
      onRenameView(prompt.name, wanted)
      onClose()
    } else if (prompt.kind === 'deleteView') {
      onDeleteView(prompt.name)
      onClose()
    } else if (prompt.kind === 'deleteCategory') {
      void run(() => qbitClient.removeCategories([prompt.name]), t('Failed to delete category'), t('Category deleted'), () => onDeleted('categories', [prompt.name]))
    } else if (prompt.kind === 'deleteUnusedCategories') {
      void run(() => qbitClient.removeCategories(prompt.names), t('Failed to delete category'), t('Unused categories deleted'), () => onDeleted('categories', prompt.names))
    } else if (prompt.kind === 'deleteUnusedTags') {
      void run(() => qbitClient.deleteTags(prompt.names), t('Failed to delete tag'), t('Unused tags deleted'), () => onDeleted('tags', prompt.names))
    } else if (prompt.kind === 'removeTracker') {
      // qBittorrent removes trackers one torrent at a time; this host may be behind several URLs.
      const urlsByHash = new Map<string, string[]>()
      for (const [url, hashes] of Object.entries(trackerMap ?? {})) {
        if (getTrackerHost(url) === prompt.host) hashes.forEach(hash => urlsByHash.set(hash, [...urlsByHash.get(hash) ?? [], url]))
      }
      void run(() => Promise.all([...urlsByHash].map(([hash, urls]) => qbitClient.removeTrackers(hash, urls))), t('Failed to remove tracker'), t('Tracker removed'), () => onDeleted('trackers', [prompt.host]))
    } else {
      void run(() => qbitClient.deleteTags([prompt.name]), t('Failed to delete tag'), t('Tag deleted'), () => onDeleted('tags', [prompt.name]))
    }
  }

  const movesUp = useApiFeature('categoryParent')
  const parent = movesUp && prompt?.kind === 'deleteCategory' ? prompt.name.slice(0, Math.max(prompt.name.lastIndexOf('/'), 0)) : ''

  const deleting = prompt?.kind === 'deleteCategory' || prompt?.kind === 'deleteTag' || prompt?.kind === 'deleteView'
    || prompt?.kind === 'deleteUnusedCategories' || prompt?.kind === 'deleteUnusedTags' || prompt?.kind === 'removeTracker'
  // qBittorrent deletes them with it, along with their folders and limits.
  const subcategories = prompt?.kind === 'deleteCategory' ? taken.categories.filter(name => name.startsWith(`${prompt.name}/`)) : []
  const creating = prompt?.kind === 'newCategory' || prompt?.kind === 'newTags'
  const category = prompt?.kind === 'newCategory' || prompt?.kind === 'editCategory'
  const title = !prompt ? '' : prompt.kind === 'newCategory' ? (prompt.parent ? t('New subcategory') : t('New category')) : prompt.kind === 'editCategory' ? t('Edit category')
    : prompt.kind === 'deleteUnusedCategories' ? t('Delete unused categories?')
    : prompt.kind === 'deleteUnusedTags' ? t('Delete unused tags?')
    : prompt.kind === 'removeTracker' ? t('Remove {host} from every torrent?', { host: prompt.host })
    : prompt.kind === 'newTags' ? t('New tags') : prompt.kind === 'editTag' ? t('Rename tag') : prompt.kind === 'renameView' ? t('Rename view')
    : prompt.kind === 'deleteCategory' ? t('Delete the {name} category?', { name: prompt.name })
    : prompt.kind === 'deleteView' ? t('Delete the {name} view?', { name: prompt.name })
    : t('Delete the {tag} tag?', { tag: prompt.name })
  const nameLabel = prompt?.kind === 'newCategory' ? t('New category name') : prompt?.kind === 'newTags' ? t('New tags, separated by commas') : t('Name')
  return (
    <Dialog open={!!prompt} onOpenChange={(open) => !open && onClose()}>
      {/* A category's settings can be taller than a phone held sideways, so the dialog scrolls. */}
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription className={cn(!deleting && prompt?.kind !== 'editTag' && 'sr-only', 'break-words')}>
              {prompt?.kind === 'deleteCategory' ? parent ? t('Torrents in it move to the {name} category. No files are deleted.', { name: parent }) : t('Torrents in it will have no category. No files are deleted.')
                : prompt?.kind === 'deleteTag' ? t('It will be removed from every torrent.')
                : prompt?.kind === 'deleteView' ? t('Only the saved filters go. Torrents stay as they are.')
                : prompt?.kind === 'editTag' ? t('Every torrent with this tag gets the new name.')
                : prompt?.kind === 'deleteUnusedCategories' || prompt?.kind === 'deleteUnusedTags' ? t('No torrent has these: {names}', { names: prompt.names.join(', ') })
                : prompt?.kind === 'removeTracker' ? t('Torrents with this tracker: {count}', { count: prompt.count })
                : title}
            </DialogDescription>
            {subcategories.length > 0 && <p className="text-sm break-words text-muted-foreground">{t('Its subcategories are deleted too: {names}', { names: subcategories.join(', ') })}</p>}
          </DialogHeader>
          {!deleting && (
            <div className="grid gap-1.5">
              <Label htmlFor="prompt-name" className="text-xs text-muted-foreground">{nameLabel}</Label>
              <Input id="prompt-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
            </div>
          )}
          {category && (
            <>
              <div className="grid gap-1.5">
                <Label htmlFor="category-save-path" className="text-xs text-muted-foreground">{t('Save path (blank = default)')}</Label>
                <Input id="category-save-path" value={path} onChange={(e) => setPath(e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="category-incomplete" className="text-xs text-muted-foreground">{t('Incomplete files')}</Label>
                <select id="category-incomplete" value={folder.incomplete} onChange={(e) => setFolder({ ...folder, incomplete: e.target.value as IncompleteFolder })} className={cn(selectClass, 'h-9 text-sm')}>
                  <option value="global">{t('Use qBittorrent\'s global setting')}</option>
                  <option value="own">{t('In a folder of their own')}</option>
                  <option value="savePath">{t('In the save path')}</option>
                </select>
              </div>
              {folder.incomplete === 'own' && (
                <div className="grid gap-1.5">
                  <Label htmlFor="category-download-path" className="text-xs text-muted-foreground">{t('Folder for incomplete files')}</Label>
                  <Input id="category-download-path" value={folder.downloadPath} onChange={(e) => setFolder({ ...folder, downloadPath: e.target.value })} />
                </div>
              )}
              {/* Older qBittorrent versions have seeding limits only for each torrent. */}
              {limitsSupported && (
                <div className="@container grid gap-2">
                  <div className="grid gap-1.5">
                    <Label htmlFor="category-share-mode" className="text-xs text-muted-foreground">{t('Seeding limits')}</Label>
                    <select id="category-share-mode" value={limits.mode} onChange={(e) => setLimits({ ...limits, mode: e.target.value as ShareLimitMode })} className={cn(selectClass, 'h-9 text-sm')}>
                      <ShareModeOptions />
                    </select>
                  </div>
                  {limits.mode === 'custom' && <ShareLimitDetails idPrefix="category-share" form={limits} onChange={setLimits} supportsAction warnings={CATEGORY_REMOVAL_WARNINGS} roomy />}
                </div>
              )}
            </>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>{t('Cancel')}</Button>
            <Button type="submit" variant={deleting ? 'destructive' : 'default'} disabled={action.isPending}>
              {deleting ? <Trash2 /> : creating ? <Plus /> : <Pencil />}
              {prompt?.kind === 'removeTracker' ? t('Remove') : deleting ? t('Delete') : creating ? t('Create') : t('Save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

interface FilterSidebarProps {
  list: TorrentList
  torrents: readonly Torrent[]
  categories: Record<string, TorrentCategory>
  tags: string[]
  views: FilterView[]
  onViewsChange: (views: FilterView[]) => void
  columnTargets: FilterTarget[]
  // Starting, stopping and deleting every torrent a choice shows, from its menu.
  groupActions: GroupActions
}

export interface GroupActions {
  start: (torrents: Torrent[]) => void
  forceStart: (torrents: Torrent[]) => void
  stop: (torrents: Torrent[]) => void
  remove: (torrents: Torrent[]) => void
}

// The actions on every torrent a choice shows, as qBittorrent offers them. Worked out when the
// menu opens, so they cover what the choice shows then.
function GroupItems({ list, listKey, value, actions }: { list: TorrentList; listKey: FilterList; value: string; actions: GroupActions }) {
  const torrents = list.torrentsIn(listKey, value)
  if (!torrents.length) return null
  return (
    <>
      <DropdownMenuItem tone="green" disabled={!torrents.some(torrent => isStartable(torrent.state))} onClick={() => actions.start(torrents)}><Play />{t('Start torrents')}</DropdownMenuItem>
      <DropdownMenuItem onClick={() => actions.forceStart(torrents)}><Zap />{t('Force start torrents')}</DropdownMenuItem>
      <DropdownMenuItem tone="yellow" disabled={torrents.every(torrent => isStoppedState(torrent.state))} onClick={() => actions.stop(torrents)}><Pause />{t('Stop torrents')}</DropdownMenuItem>
      <DropdownMenuItem variant="destructive" onClick={() => actions.remove(torrents)}><Trash2 />{t('Delete torrents')}</DropdownMenuItem>
    </>
  )
}

// Saved views, then status, categories, tags and trackers, each with tick boxes for any number of
// choices and a count of the torrents each would show. A choice can also be excluded, hiding what it matches. Views, categories and tags can be added,
// renamed, changed and deleted right here.
export function FilterSidebar({ list, torrents, categories, tags, views, onViewsChange, columnTargets, groupActions }: FilterSidebarProps) {
  const { filters } = list
  const { folded, fold, searchProps, matching } = useSidebarSections(FOLDED_KEY, initialFolded)
  const [prompt, setPrompt] = useState<Prompt | null>(null)
  const [showEmpty, setShowEmpty] = useState(() => readStored(EMPTY_STATUSES_KEY) === 'true')
  // Each choice's menu: its own items first, then the actions on its torrents. Choices with
  // neither get none.
  const items = (key: FilterList, id: string, own?: (name: string) => ReactNode) => {
    const menu = (choice: Choice) => {
      const mine = own && !choice.value.startsWith('\u0000') ? own(choice.value) : null
      if (!mine && !choice.count) return undefined
      return (
        <>
          {mine}
          {mine && choice.count > 0 && <DropdownMenuSeparator />}
          {choice.count > 0 && <GroupItems list={list} listKey={key} value={choice.value} actions={groupActions} />}
        </>
      )
    }
    let choices = choicesFor(key, list, categories, tags)
    // A picked or excluded status stays in sight, so it can be let go.
    if (key === 'statuses' && !showEmpty) choices = choices.filter(choice => choice.count > 0 || choiceState(filters, key, choice.value))
    const shown = matching(id, choices, choice => choice.label)
    if (!shown.length) return <NothingMatches />
    return shown.map(choice => <ChoiceItem key={choice.value} list={list} listKey={key} choice={choice} menu={menu(choice)} />)
  }
  // A deleted category, tag or tracker can't stay chosen, or it would hide every torrent.
  const forget = (key: FilterList, values: string[]) => {
    list.changeFilters(now => values.reduce((current, value) => renameChoice(current, key, value, null), now))
  }
  // The quick search narrows the views by name too.
  const query = foldCase(list.query.trim())
  const shownViews = matching('views', query ? views.filter(view => foldCase(view.name).includes(query)) : views, view => view.name)
  // From the stored views: another tab may have changed them since this one opened.
  const changeViews = (change: (views: FilterView[]) => FilterView[]) => {
    const next = change(loadFilterViews())
    saveFilterViews(next)
    onViewsChange(next)
  }
  // A renamed category or tag stays picked, or excluded, under its new name, in the saved views too.
  const renamed = (key: FilterList, from: string, to: string) => {
    list.changeFilters(now => renameChoice(now, key, from, to))
    changeViews(views => views.map(view => {
      const changed = renameChoice(view.filters, key, from, to)
      return changed === view.filters ? view : { ...view, filters: changed }
    }))
  }
  const renameView = (from: string, to: string) => changeViews(views => views.map(view => (view.name === from ? { ...view, name: to } : view)))
  const updateView = (name: string) => {
    changeViews(views => upsertView(views, { name, filters: { ...filters, name: filters.name.trim() } }))
    toast.success(t('View updated'))
  }
  const removeView = (name: string) => changeViews(views => views.filter(view => view.name !== name))
  const categoryNames = sortNames(Object.keys(categories))
  const tagNames = sortNames(tags)
  // Categories and tags no torrent has, for "Delete unused".
  // qBittorrent deletes a category's subcategories with it, so one whose subcategories have torrents is in use.
  // One pass over the torrents, each marking its category and the ones above it.
  const usedCategories = new Set<string>()
  for (const torrent of torrents) {
    for (let name = torrent.category ?? ''; name && !usedCategories.has(name); name = name.slice(0, Math.max(name.lastIndexOf('/'), 0))) usedCategories.add(name)
  }
  const unusedCategories = categoryNames.filter(name => !usedCategories.has(name))
  const unusedTags = tagNames.filter(name => !list.counts.tag[name])
  // Clears one section's choices, from its count.
  const clearList = (key: FilterList) => () => list.applyFilters({ ...filters, [key]: [], excluded: { ...filters.excluded, [key]: [] } })
  const toggleEmpty = () => {
    writeStored(EMPTY_STATUSES_KEY, showEmpty ? null : 'true')
    setShowEmpty(!showEmpty)
  }

  return (
    <div id="torrent-filters" className="space-y-3">
      {/* The funnel adds a filter on any table column. */}
      <SidebarHeader
        title={t('Filters')}
        count={torrents.length === 1 && list.matching.length === 1 ? t('1 torrent') : t('{count} torrents', { count: countOfAll(list.matching.length, torrents.length) })}
        filterButton={<AddFilterButton targets={columnTargets} filters={list.filters.columns ?? {}} onChange={list.setColumnFilter} active={list.columnFiltered} />}
        sidebarFiltered={list.sidebarFiltered}
        columnFiltered={list.columnFiltered}
        onClearSidebar={list.clearSidebarFilters}
        onClearColumns={list.clearColumnFilters}
      />

      <Section id="views" title={t('Views')} icon={Bookmark} chosen={0} folded={folded.includes('views')} onFold={fold} action={<SaveViewButton list={list} views={views} onViewsChange={onViewsChange} />} {...(views.length > 0 ? searchProps('views') : {})}>
        {views.length === 0 ? <li className="px-2 py-1 text-sm text-muted-foreground">{t('No saved views yet. Pick some filters, then save them here.')}</li>
          : shownViews.length === 0 ? <NothingMatches />
          : shownViews.map(view => {
            const active = sameFilters(view.filters, filters)
            return (
              <FilterItem
                key={view.name}
                single
                icon={Bookmark}
                label={view.name}
                checked={active}
                // Picking the view in force again goes back to every torrent.
                onToggle={() => (active ? list.clearFilters() : list.applyFilters(view.filters))}
                menu={(
                  <>
                    <DropdownMenuItem onClick={() => setPrompt({ kind: 'renameView', name: view.name })}><Pencil />{t('Rename')}</DropdownMenuItem>
                    <DropdownMenuItem disabled={active || !list.filtered} onClick={() => updateView(view.name)}><RefreshCw />{t('Save the current filters in it')}</DropdownMenuItem>
                    <DropdownMenuItem variant="destructive" onClick={() => setPrompt({ kind: 'deleteView', name: view.name })}><Trash2 />{t('Remove this view')}</DropdownMenuItem>
                  </>
                )}
              />
            )
          })}
      </Section>

      {/* Filters set from the table's column titles or the funnel above, each opening its editor. */}
      {activeCount(filters.columns) > 0 && (
        <Section id="columns" title={t('Column filters')} icon={Filter} chosen={activeCount(filters.columns)} onClear={list.clearColumnFilters} folded={folded.includes('columns')} onFold={fold}>
          <li><ColumnFilterChips targets={columnTargets} filters={filters.columns ?? {}} onChange={list.setColumnFilter} className="gap-1.5" /></li>
        </Section>
      )}

      <Section
        id="status" hint={EXCLUDE_HINT()} title={t('Status')} icon={Activity} chosen={chosenCount(filters, 'statuses')} onClear={clearList('statuses')} folded={folded.includes('status')} onFold={fold} {...searchProps('status')}
        action={(
          <Button type="button" variant="ghost" size="icon" className="size-7" aria-pressed={showEmpty} aria-label={showEmpty ? t('Hide empty statuses') : t('Show empty statuses')} title={showEmpty ? t('Hide empty statuses') : t('Show empty statuses')} onClick={toggleEmpty}>
            {showEmpty ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </Button>
        )}
      >
        {items('statuses', 'status', () => null)}
      </Section>

      <Section id="categories" hint={EXCLUDE_HINT()} title={t('Categories')} icon={Folder} chosen={chosenCount(filters, 'categories')} onClear={clearList('categories')} folded={folded.includes('categories')} onFold={fold} onAdd={() => setPrompt({ kind: 'newCategory' })} addLabel={t('New category')} {...searchProps('categories')}>
        {items('categories', 'categories', name => (
          <>
            <DropdownMenuItem onClick={() => setPrompt({ kind: 'editCategory', name, category: categories[name] })}><Pencil />{t('Edit category')}</DropdownMenuItem>
            <DropdownMenuItem onClick={() => setPrompt({ kind: 'newCategory', parent: name })}><FolderPlus />{t('New subcategory')}</DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onClick={() => setPrompt({ kind: 'deleteCategory', name })}><Trash2 />{t('Delete')}</DropdownMenuItem>
            {unusedCategories.length > 0 && <DropdownMenuItem variant="destructive" onClick={() => setPrompt({ kind: 'deleteUnusedCategories', names: unusedCategories })}><Trash2 />{t('Delete unused categories')}</DropdownMenuItem>}
          </>
        ))}
      </Section>

      <Section id="tags" hint={EXCLUDE_HINT()} title={t('Tags')} icon={Tags} chosen={chosenCount(filters, 'tags')} onClear={clearList('tags')} folded={folded.includes('tags')} onFold={fold} onAdd={() => setPrompt({ kind: 'newTags' })} addLabel={t('New tags')} {...searchProps('tags')}>
        {items('tags', 'tags', name => (
          <>
            <DropdownMenuItem onClick={() => setPrompt({ kind: 'editTag', name })}><Pencil />{t('Rename')}</DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onClick={() => setPrompt({ kind: 'deleteTag', name })}><Trash2 />{t('Delete')}</DropdownMenuItem>
            {unusedTags.length > 0 && <DropdownMenuItem variant="destructive" onClick={() => setPrompt({ kind: 'deleteUnusedTags', names: unusedTags })}><Trash2 />{t('Delete unused tags')}</DropdownMenuItem>}
          </>
        ))}
      </Section>

      <Section id="trackers" hint={EXCLUDE_HINT()} title={t('Trackers')} icon={Globe} chosen={chosenCount(filters, 'trackers')} onClear={clearList('trackers')} folded={folded.includes('trackers')} onFold={fold} {...searchProps('trackers')}>
        {items('trackers', 'trackers', host => (
          <DropdownMenuItem variant="destructive" onClick={() => setPrompt({ kind: 'removeTracker', host, count: list.counts.tracker[host] ?? 0 })}><Trash2 />{t('Remove from every torrent')}</DropdownMenuItem>
        ))}
      </Section>

      {/* Keyed so each prompt starts with empty fields, or the category's own save path. */}
      <PromptDialog
        key={prompt ? JSON.stringify(prompt) : 'none'}
        prompt={prompt}
        onClose={() => setPrompt(null)}
        torrents={torrents}
        taken={{ categories: categoryNames, tags: tagNames }}
        onDeleted={forget}
        onRenamed={renamed}
        onRenameView={renameView}
        onDeleteView={removeView}
      />
    </div>
  )
}
