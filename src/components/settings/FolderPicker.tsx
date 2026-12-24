import { useEffect, useRef, useState } from 'react'
import { nameOf } from '@/lib/filePaths'
import { NO_AUTOFILL } from '@/lib/noAutofill'
import { ArrowRight, ChevronUp, File, Folder, FolderCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { hasStatus, qbitClient } from '@/lib/api'
import { compareNumbered } from '@/lib/collate'
import { t } from '@/i18n'

interface FolderPickerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  start: string
  // "dirs" picks a folder, "all" picks a file, "any" picks either.
  mode: 'dirs' | 'all' | 'any'
  onPick: (path: string) => void
}

// The folder above, staying at the top: "/" and a drive's root ("C:\\") have none.
const parentOf = (path: string) => {
  if (/^[/\\]+$/.test(path)) return '/'
  const trimmed = path.replace(/[/\\]+$/, '')
  if (/^[A-Za-z]:$/.test(trimmed)) return `${trimmed}\\`
  const cut = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'))
  if (cut < 0) return trimmed
  if (cut === 0) return '/'
  const parent = trimmed.slice(0, cut)
  return /^[A-Za-z]:$/.test(parent) ? `${parent}\\` : parent
}


// Browses folders on the machine where qBittorrent runs, not on this device.
export function FolderPicker({ open, onOpenChange, start, mode, onPick }: FolderPickerProps) {
  const [dir, setDir] = useState(start || '/')
  const [entries, setEntries] = useState<{ path: string; isDir: boolean }[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  // Go reads the folder again also when it's the one shown, as after a lost connection.
  const [reads, setReads] = useState(0)
  // The first path may be a file picked before, or a folder not made yet: then it opens where that is.
  const first = useRef(true)
  const field = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    const goUp = first.current && parentOf(dir) !== dir
    const load = async () => {
      setLoading(true)
      setError(null)
      try {
        const [dirs, all] = await Promise.all([
          qbitClient.getDirectoryContent(dir, 'dirs'),
          mode !== 'dirs' ? qbitClient.getDirectoryContent(dir, 'all') : Promise.resolve([] as string[]),
        ])
        if (cancelled) return
        first.current = false
        const dirSet = new Set(dirs)
        const files = all.filter(path => !dirSet.has(path))
        setEntries([...dirs.sort(compareNumbered).map(path => ({ path, isDir: true })), ...files.sort(compareNumbered).map(path => ({ path, isDir: false }))])
      } catch (e) {
        if (cancelled) return
        first.current = false
        if (goUp && hasStatus(e, 404)) {
          cancelled = true
          setDir(parentOf(dir))
          return
        }
        setEntries([])
        setError(hasStatus(e, 404) ? t('This folder doesn\'t exist.') : t('Couldn\'t open this folder.'))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()
    return () => { cancelled = true }
  }, [dir, mode, open, reads])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} className="flex max-h-[80vh] max-w-lg flex-col overflow-hidden">
        <DialogHeader>
          <DialogTitle>{mode === 'dirs' ? t('Choose a folder') : mode === 'all' ? t('Choose a file') : t('Choose a file or folder')}</DialogTitle>
        </DialogHeader>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const value = (e.currentTarget.elements.namedItem('picker-path') as HTMLInputElement).value.trim(); if (value) { setDir(value); setReads(n => n + 1) } }}>
          <Button type="button" size="icon" variant="outline" className="size-8 shrink-0" aria-label={t('Up one folder')} onClick={() => setDir(parentOf(dir))}>
            <ChevronUp className="size-4" />
          </Button>
          <Input {...NO_AUTOFILL} ref={field} key={dir} name="picker-path" aria-label={t('Folder path')} defaultValue={dir} className="h-8 text-sm" />
          <Button type="submit" size="sm" variant="outline"><ArrowRight />{t('Go')}</Button>
        </form>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {loading ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{t('Loading...')}</p>
          ) : error ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{error}</p>
          ) : entries.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{t('Nothing in here')}</p>
          ) : (
            <ul className="text-sm">
              {entries.map(entry => (
                <li key={entry.path}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-start hover:bg-accent"
                    onClick={() => (entry.isDir ? setDir(entry.path) : (onPick(entry.path), onOpenChange(false)))}
                  >
                    {entry.isDir ? <Folder className="size-4 shrink-0 text-yellow-500" /> : <File className="size-4 shrink-0 text-muted-foreground" />}
                    <span className="break-all">{nameOf(entry.path)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex flex-wrap justify-end gap-2 border-t pt-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>{t('Cancel')}</Button>
          {mode !== 'all' && <Button className="h-auto min-h-9 max-w-full whitespace-normal" onClick={() => { onPick(field.current?.value.trim() || dir); onOpenChange(false) }}><FolderCheck />{t('Use this folder')}</Button>}
        </div>
      </DialogContent>
    </Dialog>
  )
}
