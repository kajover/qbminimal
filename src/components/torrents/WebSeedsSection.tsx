import { useState, type FormEvent } from 'react'
import { AddLinesForm } from './AddLinesForm'
import { Check, Pencil, Trash2 } from 'lucide-react'
import { ConfirmAction } from '@/components/ConfirmAction'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { disguiseUrl, useIncognito } from '@/lib/incognito'
import { useApiFeature, useTorrentAction, useWebSeeds } from '@/hooks/useApi'
import { toast } from '@/hooks/use-toast'
import { qbitClient } from '@/lib/api'
import { cn } from '@/lib/utils'
import { DetailsHeading } from './DetailsHeading'
import { t } from '@/i18n'

function WebSeedRow({ hash, url, canEdit }: { hash: string; url: string; canEdit: boolean }) {
  const incognito = useIncognito()
  const shown = incognito ? disguiseUrl(url) : url
  const action = useTorrentAction()
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(url)

  const save = (e: FormEvent) => {
    e.preventDefault()
    const newUrl = value.trim()
    if (!newUrl) {
      toast.error(t('Enter a web seed URL'))
      return
    }
    if (newUrl === url) {
      setEditing(false)
      return
    }
    action.mutateAsync({ work: () => qbitClient.editWebSeed(hash, url, newUrl), failed: t('Failed to change web seed') })
      .then(() => { setEditing(false); toast.success(t('Web seed changed')) }, () => undefined)
  }

  // The form would show the real address.
  if (editing && !incognito) {
    return (
      <li className="py-2">
        <form onSubmit={save} className="space-y-2">
          <Input aria-label={t('Web seed URL')} value={value} autoFocus onChange={(e) => setValue(e.target.value)} className="h-8 font-mono text-xs" dir="ltr" />
          <div className="flex gap-2">
            <Button type="submit" size="sm" variant="outline" className="h-8 text-xs" disabled={action.isPending}><Check />{t('Save')}</Button>
            <Button type="button" size="sm" variant="ghost" className="h-8 rounded-full text-xs" onClick={() => setEditing(false)}>{t('Cancel')}</Button>
          </div>
        </form>
      </li>
    )
  }

  return (
    <li className="flex items-start gap-1 py-1 hover:bg-muted/50">
      <p className="min-w-0 flex-1 py-1 font-mono text-xs break-all" dir="ltr">{shown}</p>
      <Button type="button" variant="ghost" size="icon" className="size-6 shrink-0" aria-label={t('Edit {url}', { url: shown })} title={t('Edit web seed')} disabled={!canEdit || incognito} onClick={() => { setValue(url); setEditing(true) }}>
        <Pencil className="size-3" />
      </Button>
      <ConfirmAction
        small
        label={t('Remove {url}', { url: shown })}
        title={t('Remove this web seed?')}
        message={t('{url} will no longer be used to download this torrent.', { url: shown })}
        confirmLabel={t('Remove')}
        disabled={action.isPending || !canEdit}
        onConfirm={() => action.mutateAsync({ work: () => qbitClient.removeWebSeeds(hash, [url]), failed: t('Failed to remove web seed') })
          .then(() => { toast.success(t('Web seed removed')) }, () => undefined)}
      >
        <Trash2 className="size-3" />
      </ConfirmAction>
    </li>
  )
}

// The add buttons for trackers and web seeds are both as wide as the longer of their labels, so
// the boxes beside them are the same width too.
export function AddButtonLabel({ webSeeds }: { webSeeds?: boolean }) {
  const labels = [t('Add trackers'), t('Add web seeds')]
  const shown = webSeeds ? 1 : 0
  return (
    <span className="grid">
      {labels.map((label, i) => <span key={label} className={cn('col-start-1 row-start-1', i !== shown && 'invisible')}>{label}</span>)}
    </span>
  )
}

// Web seeds are HTTP servers that hold the same files as the torrent.
export function WebSeedsSection({ hash }: { hash: string }) {
  // qBittorrent before 5.1 only lists them.
  const canEdit = useApiFeature('editWebSeeds')
  const { data: seeds, isLoading, isError } = useWebSeeds(hash)
  const action = useTorrentAction()
  const [newUrls, setNewUrls] = useState('')

  const add = (e: FormEvent) => {
    e.preventDefault()
    const urls = newUrls.split('\n').map(url => url.trim()).filter(Boolean)
    if (urls.length === 0) {
      toast.error(t('Enter at least one web seed URL'))
      return
    }
    action.mutateAsync({ work: () => qbitClient.addWebSeeds(hash, urls), failed: t('Failed to add web seeds') })
      .then(() => { setNewUrls(now => (now === newUrls ? '' : now)); toast.success(urls.length === 1 ? t('Web seed added') : t('Web seeds added')) }, () => undefined)
  }

  const status = (text: string) => <p className="py-2 text-xs text-muted-foreground">{text}</p>

  return (
    <section className="border-t px-2 pt-3">
      <DetailsHeading>{t('Web seeds')}</DetailsHeading>
      {isLoading ? status(t('Loading web seeds...'))
        : isError && !seeds ? status(t('Couldn\'t load web seeds'))
        : !seeds?.length ? status(t('No web seeds'))
        : (
          <ul className="divide-y text-xs">
            {seeds.map(seed => <WebSeedRow key={seed.url} canEdit={canEdit} hash={hash} url={seed.url} />)}
          </ul>
        )}
      <AddLinesForm id="new-web-seeds" label={t('Add web seeds, one URL per line')} placeholder={t('https://files.example.com/path/')} value={newUrls} onChange={setNewUrls} onSubmit={add} pending={action.isPending} disabled={!canEdit} button={<AddButtonLabel webSeeds />} className="pt-2" />
    </section>
  )
}
