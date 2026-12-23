import { useMemo, useState, type FormEvent } from 'react'
import { ArrowRight, Replace } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useTorrentAction } from '@/hooks/useApi'
import { toast } from '@/hooks/use-toast'
import { useWhileShown } from '@/hooks/useWhileShown'
import { qbitClient } from '@/lib/api'
import { planRenames, hasSlash, renameClashes, renameEntries, renameOrder, renamePattern, type RenameOptions, type RenamePart } from '@/lib/multiRename'
import { cn } from '@/lib/utils'
import type { TorrentFile } from '@/types'
import { t } from '@/i18n'

const selectClass = 'border-input dark:bg-input/30 h-9 w-full rounded-md border bg-transparent px-2 text-sm'

const START: RenameOptions = {
  search: '', replacement: '', useRegex: false, allOccurrences: false, caseSensitive: false,
  part: 'all', includeFiles: true, includeFolders: false, numberFrom: 0,
}

// Only the first renames are listed; the button says how many there are in all.
const SHOWN = 200

function Tick({ id, label, checked, onChange }: { id: string; label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <div className="flex items-center gap-2">
      <Checkbox id={id} checked={checked} onCheckedChange={(value) => onChange(!!value)} />
      <Label htmlFor={id} className="text-sm font-normal">{label}</Label>
    </div>
  )
}

// Search and replace over a torrent's file and folder names, with the new names shown before
// anything changes.
export function MultiRenameDialog({ hash, files, open, onOpenChange }: { hash: string; files: TorrentFile[]; open: boolean; onOpenChange: (open: boolean) => void }) {
  const action = useTorrentAction()
  const [options, setOptions] = useState(START)
  const set = <K extends keyof RenameOptions>(key: K, value: RenameOptions[K]) => setOptions(current => ({ ...current, [key]: value }))
  const whileShown = useWhileShown()
  const entries = useMemo(() => renameEntries(files.map(file => file.name)), [files])
  const plan = useMemo(() => planRenames(entries, options), [entries, options])
  const clashes = useMemo(() => renameClashes(entries, plan), [entries, plan])
  // Those that can't be made come first, so they're seen in a long list.
  const listed = useMemo(() => (clashes.size ? [...plan].sort((a, b) => Number(clashes.has(b.path)) - Number(clashes.has(a.path))) : plan), [plan, clashes])
  const pattern = renamePattern(options)
  const invalid = typeof pattern === 'string' ? pattern : null

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!plan.length || clashes.size) return
    const work = async () => {
      for (const entry of renameOrder(plan)) {
        await (entry.folder ? qbitClient.renameFolder(hash, entry.path, entry.newPath) : qbitClient.renameFile(hash, entry.path, entry.newPath))
      }
    }
    void action.mutateAsync({ work, failed: t('Failed to rename file') }).then(() => {
      toast.success(t('Renamed: {count}', { count: plan.length }))
      whileShown(() => onOpenChange(false))
    }, () => undefined)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{t('Rename files')}</DialogTitle>
            <DialogDescription>{t('Replace text in the names of this torrent\'s files and folders. $d is a running number ($dd for two digits); with regular expressions, $1 is a group.')}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="multi-rename-search" className="text-xs text-muted-foreground">{t('Find')}</Label>
              <Input id="multi-rename-search" autoFocus value={options.search} onChange={(e) => set('search', e.target.value)} aria-invalid={!!invalid} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="multi-rename-replace" className="text-xs text-muted-foreground">{t('Replace with')}</Label>
              <Input id="multi-rename-replace" value={options.replacement} onChange={(e) => set('replacement', e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="multi-rename-part" className="text-xs text-muted-foreground">{t('Look in')}</Label>
              <select id="multi-rename-part" value={options.part} onChange={(e) => set('part', e.target.value as RenamePart)} className={selectClass}>
                <option value="all">{t('Name and extension')}</option>
                <option value="name">{t('Name only')}</option>
                <option value="extension">{t('Extension only')}</option>
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="multi-rename-number" className="text-xs text-muted-foreground">{t('Numbers start at')}</Label>
              <Input id="multi-rename-number" type="number" min={0} step={1} value={options.numberFrom} onChange={(e) => set('numberFrom', Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <Tick id="multi-rename-regex" label={t('Use regular expressions')} checked={options.useRegex} onChange={(value) => set('useRegex', value)} />
            <Tick id="multi-rename-all" label={t('Replace every match in a name')} checked={options.allOccurrences} onChange={(value) => set('allOccurrences', value)} />
            <Tick id="multi-rename-case" label={t('Match upper and lower case')} checked={options.caseSensitive} onChange={(value) => set('caseSensitive', value)} />
            <Tick id="multi-rename-files" label={t('Files')} checked={options.includeFiles} onChange={(value) => set('includeFiles', value)} />
            <Tick id="multi-rename-folders" label={t('Folders')} checked={options.includeFolders} onChange={(value) => set('includeFolders', value)} />
          </div>
          {invalid ? <p role="alert" className="text-xs text-destructive">{invalid}</p> : options.search && (
            <div className="rounded-md border">
              {plan.length === 0 ? <p className="p-3 text-xs text-muted-foreground">{t('Nothing matches')}</p> : (
                <ul className="max-h-60 divide-y overflow-y-auto text-xs">
                  {listed.slice(0, SHOWN).map(entry => (
                    <li key={entry.path} className="flex flex-wrap items-center gap-x-2 px-3 py-1.5 break-all">
                      <span className="text-muted-foreground">{entry.name}</span>
                      <ArrowRight className="size-3 shrink-0 text-muted-foreground" aria-label={t('becomes')} />
                      <span className={cn(clashes.has(entry.path) && 'text-destructive')}>{entry.newName}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {clashes.size > 0 && <p role="alert" className="text-xs text-destructive">{plan.some(hasSlash) ? t('Names can\'t contain / or \\') : t('Can\'t rename: some names would be empty or the same as another. They are marked in red.')}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t('Cancel')}</Button>
            <Button type="submit" disabled={!plan.length || clashes.size > 0 || action.isPending}><Replace />{plan.length ? t('Rename {count}', { count: plan.length }) : t('Rename')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
