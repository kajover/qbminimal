import { foldCase } from '@/lib/collate'
import { useState, type FormEvent } from 'react'
import { changeTags, typedTags } from '@/lib/tagChanges'
import { Check, FileCheck, Folder, Plus, Power, Tag as TagIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input, Textarea } from '@/components/ui/input'
import { SearchInput } from '@/components/SearchInput'
import { FilterItem } from '@/components/FilterSidebarParts'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/NativeSelect'
import { useCategories, useTags, useTorrentAction, useTorrents } from '@/hooks/useApi'
import { moveToQueuePosition, planQueueMoves, queueLength } from '@/lib/queuePosition'
import { toast } from '@/hooks/use-toast'
import { useWhileShown } from '@/hooks/useWhileShown'
import { qbitClient } from '@/lib/api'
import { getShareLimitForm, parseShareLimits, type ShareLimitForm, type ShareLimitMode } from '@/lib/shareLimits'
import { ShareModeOptions } from './ShareLimitsForm'
import { fromKiB, toKiB } from '@/lib/format'
import { parseTags } from '@/lib/torrentFilters'
import type { Torrent } from '@/types'
import type { BulkPrompt } from './bulkActions'
import { t } from '@/i18n'

const TITLES: Record<BulkPrompt, string> = {
  category: 'Set category',
  setTags: 'Set tags',
  location: 'Move files',
  limits: 'Speed limits',
  shareLimits: 'Seeding limits',
  autoOn: 'Turn on automatic management?',
  recheck: 'Recheck the data?',
  queuePosition: 'Set queue position',
  comment: 'Comment',
}

// Rechecking reads every file again, which takes long for big torrents, so it's asked first.
export const recheckMessage = (count: number) =>
  t('qBittorrent reads all the downloaded data of {count} {noun} again to check it. Until then it doesn\'t download or seed.', { count, noun: count === 1 ? t('torrent') : t('torrents') })

const same = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'accent' }) === 0

// A searchable list to pick from: one choice for a category, any number for tags. A name typed
// that isn't there yet can be created from the list's last row.
function PickList({ options: known, picked, mixed = [], multiple, onPick, query, onQuery, createLabel, counts }: {
  options: { value: string; label: string }[]
  picked: string[]
  // Choices some of the torrents have, left as they are: shown with a dash.
  mixed?: string[]
  multiple?: boolean
  onPick: (value: string) => void
  query: string
  onQuery: (text: string) => void
  // The last row's text for a new name, or nothing where new names can't be made.
  createLabel?: (name: string) => string
  // How many of the torrents have each choice.
  counts?: ReadonlyMap<string, number>
}) {
  const wanted = query.trim()
  // A new name that was picked gets a row too, so it shows as ticked and can be unticked.
  const options = [...known, ...picked.filter(value => !known.some(option => option.value === value)).map(value => ({ value, label: value }))]
  const shown = options.filter(option => foldCase(option.label).includes(foldCase(wanted)))
  const canCreate = createLabel && wanted && !options.some(option => same(option.value, wanted))
  return (
    <div className="space-y-2">
      <SearchInput aria-label={t('Search')} placeholder={createLabel ? t('Search or type a new name') : t('Search')} autoFocus value={query} onValueChange={onQuery} />
      <ul className="max-h-64 space-y-px overflow-y-auto rounded-md border p-1">
        {shown.map(option => (
          <FilterItem key={option.value} single={!multiple} icon={multiple ? TagIcon : Folder} label={option.label} muted={option.value === ''} count={counts?.get(option.value)} checked={picked.includes(option.value)} mixed={mixed.includes(option.value)} onToggle={() => onPick(option.value)} />
        ))}
        {canCreate && <FilterItem single icon={Plus} label={createLabel(wanted)} checked={false} onToggle={() => { onPick(wanted); onQuery('') }} />}
        {!shown.length && !canCreate && <li className="px-2 py-1 text-sm text-muted-foreground">{t('Nothing matches')}</li>}
      </ul>
      {/* Picked names, new ones too, stay in sight while the search narrows the list. */}
      {multiple && picked.length > 0 && <p className="text-xs text-muted-foreground wrap-anywhere">{picked.join(', ')}</p>}
    </div>
  )
}

// Speed limits start from the torrents' own in KiB/s when they share them. A box left blank keeps
// each torrent's limit as it is.
function sharedKiB(torrents: readonly Torrent[], pick: (torrent: Torrent) => number): string {
  const limits = new Set(torrents.map(torrent => Math.max(pick(torrent), 0)))
  return limits.size === 1 ? toKiB([...limits][0]) : ''
}


interface BulkPromptDialogProps {
  torrents: Torrent[]
  prompt: BulkPrompt | null
  onClose: () => void
}

// Asks for the value an action needs, then applies it to every torrent it was opened for.
export function BulkPromptDialog({ torrents, prompt, onClose }: BulkPromptDialogProps) {
  return (
    <Dialog open={!!prompt} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {/* Keyed, so each opening starts from the torrents' current values. */}
        {prompt && <PromptForm key={prompt} prompt={prompt} torrents={torrents} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  )
}

function PromptForm({ prompt, torrents: opened, onClose }: { prompt: BulkPrompt; torrents: Torrent[]; onClose: () => void }) {
  // The torrents it opened for, like the delete dialog: a filter dropping one as its state changes
  // mustn't quietly leave it out.
  const [torrents] = useState(opened)
  const action = useTorrentAction()
  const whileShown = useWhileShown()
  const { data: categories } = useCategories()
  const { data: allTags } = useTags()
  const [query, setQuery] = useState('')
  // The search text last used to pick a tag from the list.
  const [searchedFor, setSearchedFor] = useState<string | null>(null)
  // How many of the torrents have each tag.
  const tagCounts = new Map<string, number>()
  for (const torrent of torrents) for (const tag of parseTags(torrent.tags)) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1)
  // Tags start ticked where every torrent has them and with a dash where only some do; a category
  // starts from the torrents' own when they share one.
  const [picked, setPicked] = useState<string[]>(() => (prompt === 'category'
    ? (torrents.every(t => t.category === torrents[0]?.category) ? [torrents[0]?.category ?? ''] : [])
    : [...tagCounts].filter(([, n]) => n === torrents.length).map(([tag]) => tag)))
  const [someHave] = useState(() => [...tagCounts].filter(([, n]) => n < torrents.length).map(([tag]) => tag))
  const [mixed, setMixed] = useState(someHave)
  // A dashed tag goes to all of them, then none, then back to as it was.
  const pick = (value: string) => {
    // A pick from the list is the answer, so the search that found it no longer counts.
    if (prompt === 'category') {
      setPicked([value])
      setQuery('')
      return
    }
    if (query.trim()) setSearchedFor(query)
    if (mixed.includes(value)) {
      setMixed(mixed.filter(v => v !== value))
      setPicked([...picked, value])
    } else if (picked.includes(value)) setPicked(picked.filter(v => v !== value))
    else if (someHave.includes(value)) setMixed([...mixed, value])
    else setPicked([...picked, value])
  }
  const { data: allTorrents } = useTorrents()
  // Their positions by now: another torrent may have finished or moved since it opened.
  const positions = new Map((allTorrents ?? []).map(torrent => [torrent.hash, torrent.priority]))
  const queued = torrents.map(torrent => ({ hash: torrent.hash, priority: positions.get(torrent.hash) ?? torrent.priority })).filter(torrent => torrent.priority > 0).sort((a, b) => a.priority - b.priority)
  const length = queueLength(allTorrents ?? [])
  const first = torrents[0]
  // Then the box starts empty, which leaves each as it is.
  const commentsDiffer = torrents.some(t => (t.comment ?? '') !== (first?.comment ?? ''))
  const [value, setValue] = useState(() => {
    if (prompt === 'category') return torrents.every(t => t.category === first?.category) ? first?.category ?? '' : ''
    if (prompt === 'location') return first?.save_path ?? ''
    if (prompt === 'queuePosition') return queued[0] ? String(queued[0].priority) : ''
    if (prompt === 'limits') return sharedKiB(torrents, t => t.dl_limit)
    if (prompt === 'comment') return commentsDiffer ? '' : first?.comment ?? ''
    return ''
  })
  const [second, setSecond] = useState(() => (prompt === 'limits' ? sharedKiB(torrents, t => t.up_limit) : ''))
  // Seeding limits start from the torrents' own when they share them, so one change keeps the rest.
  // Null leaves each torrent's as they are, which is the start when they differ.
  const [share, setShare] = useState<ShareLimitForm | null>(() => {
    const forms = torrents.map(torrent => getShareLimitForm(torrent))
    const same = forms.every(form => JSON.stringify(form) === JSON.stringify(forms[0]))
    return same && forms[0] ? forms[0] : null
  })
  const [limitsDiffer] = useState(!share)
  const pickMode = (mode: string) => setShare(mode ? { ...(share ?? { ratio: '', seedingMinutes: '', inactiveMinutes: '', action: 'Default' }), mode: mode as ShareLimitMode } : null)
  const removal = share?.action === 'Remove' ? t('Remove the torrent, keep its files') : share?.action === 'RemoveWithContent' ? t('Remove the torrent and delete its files') : null
  const hashes = torrents.map(t => t.hash)
  const count = torrents.length
  const noun = count === 1 ? t('torrent') : t('torrents')

  const apply = (work: () => Promise<unknown>, done: string, failed: string) =>
    action.mutateAsync({ work, failed }).then(() => { toast.success(done); whileShown(onClose) }, () => undefined)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    switch (prompt) {
      case 'category': {
        // Enter in the search field takes the one match, or the name typed.
        const names = Object.keys(categories ?? {})
        const wanted = query.trim()
        // Theirs differ and none was picked.
        if (!wanted && !picked.length) return onClose()
        const matches = names.filter(name => foldCase(name).includes(foldCase(wanted)))
        const category = wanted ? names.find(name => name === wanted) ?? names.find(name => same(name, wanted)) ?? (matches.length === 1 ? matches[0] : wanted) : picked[0] ?? ''
        const isNew = category !== '' && !names.includes(category)
        return apply(async () => {
          if (isNew) await qbitClient.createCategory(category, '')
          await qbitClient.setCategory(hashes, category)
        }, isNew ? t('Category created and set') : t('Category set'), t('Failed to set category'))
      }
      case 'setTags': {
        // Names typed but not picked from the list count too. Ticked tags go on every torrent,
        // unticked ones come off, and dashed ones stay as they are.
        // Text that found a tag picked from the list was a search; any other is a tag's name.
        const wanted = [...new Set([...picked, ...(query === searchedFor ? [] : typedTags(query, allTags ?? []))])]
        const added = wanted.filter(tag => tagCounts.get(tag) !== torrents.length)
        const removed = [...tagCounts.keys()].filter(tag => !wanted.includes(tag) && !mixed.includes(tag))
        if (!added.length && !removed.length) return onClose()
        return apply(() => changeTags(hashes, added, removed), t('Tags saved'), t('Failed to save tags'))
      }
      case 'comment':
        if (commentsDiffer && value === '') return onClose()
        return apply(() => qbitClient.setComment(hashes, value.trim()), t('Comment saved'), t('Failed to save comment'))
      case 'location':
        if (!value.trim()) return toast.error(t('Enter a folder'))
        return apply(() => qbitClient.setLocation(hashes, value.trim()), t('Move started'), t('Failed to move'))
      case 'limits': {
        // A box left as it was sends nothing: it shows whole KiB, which would round the limit.
        const dl = value.trim() === '' || value === sharedKiB(torrents, t => t.dl_limit) ? null : Number(value)
        const up = second.trim() === '' || second === sharedKiB(torrents, t => t.up_limit) ? null : Number(second)
        if ((dl !== null && !(dl >= 0)) || (up !== null && !(up >= 0))) return toast.error(t('Enter 0 or a higher number'))
        if (dl === null && up === null) return onClose()
        return apply(async () => {
          if (dl !== null) await qbitClient.setDownloadLimit(hashes, fromKiB(dl))
          if (up !== null) await qbitClient.setUploadLimit(hashes, fromKiB(up))
        }, t('Speed limits saved'), t('Failed to save speed limits'))
      }
      case 'shareLimits': {
        if (!share) return onClose()
        const limits = parseShareLimits(share)
        if (!limits) return toast.error(t('Check the seeding limits'), { description: t('Use 0 or higher, with whole minutes. Leave a box blank for no limit.') })
        return apply(() => qbitClient.setShareLimits(hashes, limits), t('Seeding limits saved'), t('Failed to save seeding limits'))
      }
      case 'queuePosition': {
        const target = Number(value)
        if (!Number.isInteger(target) || target < 1) return toast.error(t('Enter a whole number from 1'))
        // Finished meanwhile, so they left the queue.
        if (!queued.length) return onClose()
        // Torrents outside the queue have no position to change.
        const moves = planQueueMoves(queued.length === 1 ? queued[0].priority : null, target, queued.length, length)
        return apply(() => moveToQueuePosition(queued.map(torrent => torrent.hash), moves), t('Queue order changed'), t('Failed to change queue order'))
      }
      case 'autoOn':
        return apply(() => qbitClient.setAutoManagement(hashes, true), t('Automatic management on'), t('Failed to change automatic management'))
      case 'recheck':
        return apply(() => qbitClient.recheckTorrents(hashes), t('Recheck started'), t('Failed to start recheck'))
    }
  }

  const description = prompt === 'queuePosition'
    ? t('1 is the top of the queue, {length} its end.', { length })
    : prompt === 'recheck'
    ? recheckMessage(count)
    : prompt === 'autoOn'
    ? t('qBittorrent will set the location of {count} {noun} from their categories, and may move their files.', { count, noun })
    : prompt === 'location'
      ? t('Moves the files of {count} {noun} to this folder on qBittorrent\'s machine.', { count, noun })
      : t('Applies to {count} {noun}.', { count, noun })

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t(TITLES[prompt])}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <form onSubmit={submit} className="space-y-3">
        {prompt === 'category' && (
          <PickList
            options={[{ value: '', label: t('No category') }, ...Object.keys(categories ?? {}).sort((a, b) => a.localeCompare(b)).map(name => ({ value: name, label: name }))]}
            picked={picked} onPick={pick} query={query} onQuery={setQuery}
            createLabel={name => t('New category: {name}', { name })}
          />
        )}
        {prompt === 'setTags' && (
          // Every tag, with how many of these torrents have it.
          <PickList
            multiple
            options={[...new Set([...(allTags ?? []), ...tagCounts.keys()])].sort((a, b) => a.localeCompare(b)).map(name => ({ value: name, label: name }))}
            picked={picked} mixed={mixed} onPick={pick} query={query} onQuery={setQuery} counts={tagCounts}
            createLabel={name => t('New tag: {name}', { name })}
          />
        )}
        {prompt === 'comment' && <Textarea aria-label={t('Comment')} placeholder={commentsDiffer ? t('Unchanged') : undefined} rows={6} autoFocus value={value} onChange={(e) => setValue(e.target.value)} className="text-sm" />}
        {prompt === 'location' && <Input aria-label={t('Folder')} autoFocus value={value} onChange={(e) => setValue(e.target.value)} />}
        {prompt === 'queuePosition' && <Input aria-label={t('Queue position')} type="number" inputMode="numeric" min={1} max={length} step={1} autoFocus value={value} onChange={(e) => setValue(e.target.value)} />}
        {prompt === 'limits' && (
          // A label that wraps to more lines than its neighbour's keeps both fields on one level.
          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col justify-between gap-1">
              <Label htmlFor="bulk-dl" className="text-xs text-muted-foreground">{t('Download (KiB/s, 0 = none)')}</Label>
              <Input id="bulk-dl" type="number" min={0} placeholder={t('Unchanged')} value={value} onChange={(e) => setValue(e.target.value)} />
            </div>
            <div className="flex flex-col justify-between gap-1">
              <Label htmlFor="bulk-up" className="text-xs text-muted-foreground">{t('Upload (KiB/s, 0 = none)')}</Label>
              <Input id="bulk-up" type="number" min={0} placeholder={t('Unchanged')} value={second} onChange={(e) => setSecond(e.target.value)} />
            </div>
          </div>
        )}
        {prompt === 'shareLimits' && (
          <div className="space-y-2">
            <NativeSelect aria-label={t('Seeding limits')} className="w-full" value={share?.mode ?? ''} onChange={(e) => pickMode(e.target.value)}>
              {limitsDiffer && <option value="">{t('Unchanged')}</option>}
              <ShareModeOptions />
            </NativeSelect>
            {share?.mode === 'custom' && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <Input aria-label={t('Ratio')} type="number" min={0} step="any" placeholder={t('Ratio')} value={share.ratio} onChange={(e) => setShare({ ...share, ratio: e.target.value })} />
                <Input aria-label={t('Seeding time (minutes)')} type="number" min={0} step={1} placeholder={t('Seeding minutes')} value={share.seedingMinutes} onChange={(e) => setShare({ ...share, seedingMinutes: e.target.value })} />
                <Input aria-label={t('Inactive time (minutes)')} type="number" min={0} step={1} placeholder={t('Inactive minutes')} value={share.inactiveMinutes} onChange={(e) => setShare({ ...share, inactiveMinutes: e.target.value })} />
              </div>
            )}
            {/* Their shared action isn't chosen here but stays, so one that removes torrents is named. */}
            {share?.mode === 'custom' && removal && <p role="alert" className="text-xs text-destructive">{t('When a limit is reached')}: {removal}</p>}
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>{t('Cancel')}</Button>
          <Button type="submit" disabled={action.isPending}>{prompt === 'autoOn' ? <Power /> : prompt === 'recheck' ? <FileCheck /> : <Check />}
            {prompt === 'autoOn' ? t('Turn on') : prompt === 'recheck' ? t('Recheck') : t('Apply')}</Button>
        </DialogFooter>
      </form>
    </>
  )
}
