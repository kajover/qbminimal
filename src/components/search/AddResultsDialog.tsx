import { useState, type FormEvent } from 'react'
import { Loader2, Plus } from 'lucide-react'
import { SavePathField } from '@/components/torrents/SavePathField'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/NativeSelect'
import { useApiFeature, useCategories } from '@/hooks/useApi'
import { lastPlace, type AddPlace } from '@/lib/addPlace'
import { countText, isMagnet, resultKey, sizeText } from '@/lib/searchFilters'
import type { SearchResult } from '@/types'
import { sortNames } from '@/lib/collate'
import { t } from '@/i18n'

interface AddResultsDialogProps {
  // The results asked about, or null while closed.
  adding: SearchResult[] | null
  busy: boolean
  onClose: () => void
  // Without a place where qBittorrent takes none.
  onAdd: (results: SearchResult[], place: AddPlace | null) => void
}

// Asks before adding search results, and where they go: the category and folder start as the last
// ones used, here or on the Add page.
export function AddResultsDialog({ adding, busy, onClose, onAdd }: AddResultsDialogProps) {
  return (
    <Dialog open={!!adding} onOpenChange={(open) => !open && onClose()}>
      {adding && <Contents adding={adding} busy={busy} onClose={onClose} onAdd={onAdd} />}
    </Dialog>
  )
}

function Contents({ adding, busy, onClose, onAdd }: AddResultsDialogProps & { adding: SearchResult[] }) {
  const { data: categories } = useCategories()
  const [place, setPlace] = useState(lastPlace)
  const names = sortNames(Object.keys(categories ?? {}))
  // A remembered category deleted since is left out, rather than sent to qBittorrent.
  const category = categories && !names.includes(place.category) ? '' : place.category
  // Before 5.2, qBittorrent takes no folder or category for what a plugin downloads.
  const throughPlugins = useApiFeature('searchDownloader')
  const placeable = throughPlugins || adding.every(result => !result.engineName || isMagnet(result.fileUrl))
  const submit = (event: FormEvent) => {
    event.preventDefault()
    onAdd(adding, placeable ? { savePath: place.savePath.trim(), category } : null)
  }
  return (
    // It starts on the dialog itself, not on the category, so Enter adds right away. On low screens
    // the names and fields scroll, and the buttons stay in sight.
    <DialogContent className="flex max-h-[90dvh] flex-col" onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement).focus() }}>
      <DialogHeader>
        <DialogTitle>{adding.length > 1 ? t('Add {count} torrents?', { count: adding.length }) : t('Add this torrent?')}</DialogTitle>
        {!placeable && <DialogDescription>{t('qBittorrent downloads it with your default settings.')}</DialogDescription>}
      </DialogHeader>
      <form onSubmit={submit} className="flex min-h-0 flex-col gap-4">
        {/* Room at the sides for the fields' focus rings, which scrolling would cut off. */}
        <div className="-mx-1 grid min-h-0 gap-4 overflow-y-auto px-1 pb-1">
          {adding.length === 1 && (
            // One line each, clipped where the window is too narrow; hovering gives the whole name.
            // min-w-0, so the dialog's grid lets the line shrink below the name's width.
            <div className="min-w-0 space-y-1 text-sm">
              <p className="truncate font-medium" title={adding[0].fileName}>{adding[0].fileName}</p>
              <p className="text-muted-foreground">{sizeText(adding[0].fileSize)} · {t('{seeds} seeds · {leeches} leeches', { seeds: countText(adding[0].nbSeeders), leeches: countText(adding[0].nbLeechers) })}</p>
            </div>
          )}
          {adding.length > 1 && (
            <div className="min-w-0 space-y-1 text-sm">
              <ul className="max-h-32 space-y-1 overflow-y-auto">
                {adding.map(result => <li key={resultKey(result)} className="truncate" title={result.fileName}>{result.fileName}</li>)}
              </ul>
              <p className="text-muted-foreground">{sizeText(adding.some(result => result.fileSize < 0) ? -1 : adding.reduce((sum, result) => sum + result.fileSize, 0))}</p>
            </div>
          )}
          {placeable && (
            <div className="grid gap-3">
              <div className="grid gap-1">
                <Label htmlFor="search-add-category" className="text-xs text-muted-foreground">{t('Category')}</Label>
                <NativeSelect id="search-add-category" className="w-full" value={category} onChange={(e) => setPlace(current => ({ ...current, category: e.target.value }))}>
                  <option value="">{t('No category')}</option>
                  {names.map(name => <option key={name} value={name}>{name}</option>)}
                </NativeSelect>
              </div>
              <SavePathField id="search-add-path" value={place.savePath} onChange={(savePath) => setPlace(current => ({ ...current, savePath }))} category={category} autoTMM="" />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>{t('Cancel')}</Button>
          <Button type="submit" disabled={busy} className="gap-2">
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus />}
            {t('Add')}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  )
}
