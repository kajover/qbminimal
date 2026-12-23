import { supportsFeature } from '@/lib/apiVersion'
import { useApiFeature, useWebApiVersion } from '@/hooks/useApi'
import { useState } from 'react'
import { NO_AUTOFILL } from '@/lib/noAutofill'
import { Copy, Plus, Save, Send, Trash2 } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ConfirmAction } from '@/components/ConfirmAction'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toast, reportFailure } from '@/hooks/use-toast'
import { qbitClient } from '@/lib/api'
import { copyText } from '@/lib/clipboard'
import { changeRemembered, useRemembered } from '@/hooks/useRemembered'
import type { Cookie } from '@/types'
import { t } from '@/i18n'

const selectClass = 'border-input dark:bg-input/30 h-9 w-full rounded-md border bg-transparent px-2 text-sm'
// At the end of its label's row, only as wide as it needs.
const endSelectClass = selectClass.replace('w-full', 'w-auto max-w-full')

// qBittorrent stores each watched folder with 0 (save there), 1 (default save path), or a path.
type WatchTarget = 0 | 1 | string

export function ScanDirsEditor({ value, onChange, disabled }: { value: unknown; onChange: (value: Record<string, WatchTarget>) => void; disabled?: boolean }) {
  const dirs = Object.entries((value && typeof value === 'object' ? value : {}) as Record<string, WatchTarget>)
  const [rows, setRows] = useState(dirs.length ? dirs : [])
  // Rows hold folders still being typed, so they follow the value only when it changes from
  // outside, as Discard does, not when it is what these rows just sent.
  const valueKey = JSON.stringify(value ?? {})
  const [seen, setSeen] = useState({ value: valueKey, sent: valueKey })
  if (valueKey !== seen.value) {
    setSeen({ value: valueKey, sent: seen.sent })
    if (valueKey !== seen.sent) setRows(dirs)
  }

  // The box being typed in isn't marked as empty yet. A new row starts in its own.
  const [typing, setTyping] = useState('')
  const leave = (name: string) => {
    const mark = () => setTyping(current => (current === name ? '' : current))
    // The note moves what's below it, so it waits for the click that left the box to land.
    if ('pointer' in document.documentElement.dataset) window.addEventListener('click', () => setTimeout(mark), { once: true })
    else mark()
  }
  const box = (name: string, text: string) => {
    const missing = !text.trim() && typing !== name && !disabled
    return { missing, props: { ...NO_AUTOFILL, value: text, disabled, onFocus: () => setTyping(name), onBlur: () => leave(name), 'aria-invalid': missing, 'aria-describedby': missing ? `watched-${name}` : undefined, className: 'h-8 text-sm' } }
  }
  const missingNote = (name: string, text: string) => <p id={`watched-${name}`} className="text-xs text-destructive">{text}</p>

  const update = (next: [string, WatchTarget][]) => {
    setRows(next)
    const changed = Object.fromEntries(next.filter(([path]) => path.trim()).map(([path, target]) => [path.trim(), target]))
    setSeen(current => ({ ...current, sent: JSON.stringify(changed) }))
    onChange(changed)
  }

  return (
    <div className="space-y-2">
      {rows.length === 0 && <p className="text-xs text-muted-foreground">{t('No watched folders')}</p>}
      {rows.map(([path, target], i) => {
        const folder = box(`path-${i}`, path)
        const other = typeof target === 'string' ? box(`target-${i}`, target) : null
        return (
        <div key={i} className="space-y-1 rounded-md border p-2">
          <div className="flex gap-2">
            <Input {...folder.props} autoFocus={typing === `path-${i}`} aria-label={t('Watched folder')} placeholder={t('Folder to watch')} onChange={(e) => update(rows.map((row, j) => (j === i ? [e.target.value, row[1]] : row)))} />
            <Button type="button" size="icon" variant="ghost" className="size-8 shrink-0" aria-label={t('Remove watched folder')} disabled={disabled} onClick={() => update(rows.filter((_, j) => j !== i))}>
              <Trash2 className="size-4" />
            </Button>
          </div>
          {folder.missing && missingNote(`path-${i}`, t('Enter a folder. Without one, this entry isn\'t saved.'))}
          <select
            aria-label={t('Save torrents from this folder to')}
            value={typeof target === 'string' ? 'other' : String(target)}
            disabled={disabled}
            onChange={(e) => update(rows.map((row, j) => (j === i ? [row[0], e.target.value === 'other' ? '' : (Number(e.target.value) as 0 | 1)] : row)))}
            className={selectClass}
          >
            <option value="0">{t('Save to the watched folder')}</option>
            <option value="1">{t('Save to the default save path')}</option>
            <option value="other">{t('Save to another folder')}</option>
          </select>
          {other && (
            <Input {...other.props} aria-label={t('Save folder')} placeholder={t('Save folder')} onChange={(e) => update(rows.map((row, j) => (j === i ? [row[0], e.target.value] : row)))} />
          )}
          {other?.missing && missingNote(`target-${i}`, t('Enter the folder to save to.'))}
        </div>
        )
      })}
      <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => { setTyping(`path-${rows.length}`); update([...rows, ['', 0]]) }}>
        <Plus className="me-1 size-4" />{' '}{t('Add folder')}
      </Button>
    </div>
  )
}

export function ApiKeyField({ value }: { value: unknown }) {
  const queryClient = useQueryClient()
  const supported = useApiFeature('apiKey')
  // The settings are read again after a change, so the key is right when this shows again.
  const [changed, setChanged] = useState<string | null>(null)
  const key = changed ?? (typeof value === 'string' ? value : '')
  const setKey = (next: string) => {
    setChanged(next)
    void queryClient.invalidateQueries({ queryKey: ['preferences'] })
  }
  const [shown, setShown] = useState<string | null>(null)

  const rotate = async () => {
    try {
      const next = await qbitClient.rotateApiKey()
      setKey(next)
      setShown(next)
      toast.success(t('New API key created'), { description: t('Copy it now. Anything using the old key stops working.') })
    } catch (e) {
      reportFailure(t('Couldn\'t create an API key'), e)
    }
  }

  const remove = async () => {
    try {
      await qbitClient.deleteApiKey()
      setKey('')
      setShown(null)
      toast.success(t('API key deleted'))
    } catch (e) {
      reportFailure(t('Couldn\'t delete the API key'), e)
    }
  }

  return (
    <div className="space-y-2">
      <p className="break-all font-mono text-xs">{shown ?? (key ? `${key.slice(0, 6)}${'•'.repeat(12)}` : t('No API key'))}</p>
      <div className="flex flex-wrap gap-2">
        {shown && <Button type="button" size="sm" variant="outline" onClick={async () => { if (await copyText(shown)) toast.success(t('API key copied')); else toast.error(t("Couldn't copy {label}", { label: t('API key') })) }}><Copy />{t('Copy')}</Button>}
        <ConfirmAction disabled={!supported} buttonLabel={key ? t('Create a new key') : t('Create a key')} label={t('Create an API key')} title={key ? t('Replace the API key?') : t('Create an API key?')} message={t('Apps can use an API key instead of your password. A new key replaces the old one, which stops working.')} confirmLabel={t('Create')} onConfirm={rotate} />
        {key && <ConfirmAction buttonLabel={t('Delete key')} label={t('Delete the API key')} title={t('Delete the API key?')} message={t('Anything using it stops working.')} confirmLabel={t('Delete')} onConfirm={remove} />}
      </div>
    </div>
  )
}

export function NetworkInterfaceField({ value, onChange, disabled }: { value: unknown; onChange: (value: string) => void; disabled?: boolean }) {
  const { data: interfaces } = useQuery({ queryKey: ['app', 'interfaces'], queryFn: () => qbitClient.getNetworkInterfaces() })
  const current = typeof value === 'string' ? value : ''
  return (
    <select aria-label={t('Network interface')} value={current} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={endSelectClass}>
      <option value="">{t('Any interface')}</option>
      {current && !interfaces?.some(i => i.value === current) && <option value={current}>{current}</option>}
      {(interfaces ?? []).map(i => <option key={i.value} value={i.value}>{i.name}</option>)}
    </select>
  )
}

export function InterfaceAddressField({ value, iface, onChange, disabled }: { value: unknown; iface: string; onChange: (value: string) => void; disabled?: boolean }) {
  const { data: addresses } = useQuery({ queryKey: ['app', 'interfaceAddresses', iface], queryFn: () => qbitClient.getInterfaceAddresses(iface) })
  const current = typeof value === 'string' ? value : ''
  return (
    <select aria-label={t('IP address to bind to')} value={current} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={endSelectClass}>
      <option value="">{t('All addresses')}</option>
      <option value="0.0.0.0">{t('All IPv4 addresses')}</option>
      <option value="::">{t('All IPv6 addresses')}</option>
      {current && !['', '0.0.0.0', '::'].includes(current) && !addresses?.includes(current) && <option value={current}>{current}</option>}
      {(addresses ?? []).map(address => <option key={address} value={address}>{address}</option>)}
    </select>
  )
}

// Stops qBittorrent itself. Nothing in this app can start it again.
export function ShutdownButton() {
  const shutdown = async () => {
    try {
      await qbitClient.shutdown()
      toast.success(t('qBittorrent is shutting down'), { description: t('This page stops working until qBittorrent is started again.') })
    } catch (e) {
      reportFailure(t('Couldn\'t shut down qBittorrent'), e)
    }
  }
  return (
    <div className="space-y-1">
      <ConfirmAction
        buttonLabel={t('Shut down qBittorrent')}
        label={t('Shut down qBittorrent')}
        title={t('Shut down qBittorrent?')}
        message={t('All downloads and seeding stop, and this page can\'t start it again. Starting it again has to happen wherever qBittorrent runs.')}
        confirmLabel={t('Shut down')}
        onConfirm={shutdown}
      />
      <p className="text-xs text-muted-foreground">{t('Stops every transfer and closes qBittorrent. Starting it again has to happen on its machine.')}</p>
    </div>
  )
}

export function TestEmailButton({ disabled, unsaved }: { disabled?: boolean; unsaved: boolean }) {
  const [sending, setSending] = useState(false)
  const send = async () => {
    setSending(true)
    try {
      await qbitClient.sendTestEmail()
      toast.success(t('Test email sent'), { description: t('Check the inbox you entered.') })
    } catch (e) {
      reportFailure(t('Couldn\'t send the test email'), e)
    } finally {
      setSending(false)
    }
  }
  return (
    <div className="space-y-1">
      <Button type="button" size="sm" variant="outline" disabled={disabled || sending || unsaved} onClick={send}><Send />{t('Send a test email')}</Button>
      {unsaved && <p className="text-xs text-muted-foreground">{t('Save your changes first. The test uses the saved settings.')}</p>}
    </div>
  )
}

export function TrackerUrlList({ value }: { value: unknown }) {
  const list = typeof value === 'string' ? value.trim() : ''
  return list ? <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap break-all rounded-md bg-muted p-2 text-xs">{list}</pre> : <p className="text-xs text-muted-foreground">{t('Nothing downloaded yet')}</p>
}

// An expiry out of a date's range shows an empty field instead of breaking the page, as does a cookie
// that lasts until qBittorrent closes (-1 or 0). A year being typed starts out as 0002, long before 1970.
const dateOf = (seconds: number) => {
  if (seconds === -1 || seconds === 0) return ''
  const date = new Date(seconds * 1000)
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10)
}

const emptyCookie = (): Cookie => ({ name: '', domain: '', path: '/', value: '', expirationDate: Math.floor(Date.now() / 1000) + 365 * 86400 })

// Cookies with the same domain, path and name are one: a new value replaces the old.
const cookieKey = ({ domain, path, name }: Cookie) => JSON.stringify([domain, path, name])

// Saved straight away with its own button, since qBittorrent keeps cookies apart from the other settings.
export function CookiesEditor() {
  const { data: version } = useWebApiVersion()
  const { data, refetch, isError } = useQuery({ queryKey: ['app', 'cookies'], queryFn: () => qbitClient.getCookies() })
  // Edits start from what qBittorrent has, until the first change makes them our own. Like other
  // unsaved settings they stay while another section or page shows.
  const [edited, setEdited] = useRemembered<Cookie[] | null>('settings.cookies', null)
  // The cookies the edits started from.
  const [base, setBase] = useRemembered<Cookie[]>('settings.cookiesBase', [])
  const [saving, setSaving] = useState(false)
  const rows = edited ?? data ?? null

  if (version && !supportsFeature(version, 'cookies')) return <p className="text-xs text-muted-foreground">{t('This needs qBittorrent 5.1 or newer.')}</p>
  if (isError && !rows) return <p className="text-xs text-muted-foreground">{t('Couldn\'t load cookies')}</p>
  if (!rows) return <p className="text-xs text-muted-foreground">{t('Loading cookies...')}</p>

  const setRows = (next: Cookie[]) => {
    if (!edited) setBase(rows)
    setEdited(next)
  }
  const update = (i: number, changes: Partial<Cookie>) => setRows(rows.map((row, j) => (j === i ? { ...row, ...changes } : row)))

  const save = async () => {
    // A row nothing was typed in is left out. One without a name or domain would be lost.
    const cookies = rows.filter(row => row.name.trim() || row.domain.trim() || row.value.trim())
    const missing = [
      ...(cookies.some(row => !row.domain.trim()) ? [t('Cookie domain')] : []),
      ...(cookies.some(row => !row.name.trim()) ? [t('Cookie name')] : []),
    ]
    if (missing.length) {
      toast.error(t('Check these settings'), { description: missing.join(', ') })
      return
    }
    setSaving(true)
    try {
      // The whole list is replaced, and qBittorrent may have got cookies since the page read it. So
      // only what was changed here goes on top of what it has now.
      const now = await qbitClient.getCookies()
      // A space pasted along would keep the cookie from ever being used.
      const changed = cookies.filter(row => !base.includes(row)).map(row => ({ ...row, domain: row.domain.trim(), path: row.path.trim(), name: row.name.trim() }))
      const replaced = new Set([...changed, ...base.filter(row => !rows.includes(row))].map(cookieKey))
      await qbitClient.setCookies(edited ? [...now.filter(row => !replaced.has(cookieKey(row))), ...changed] : now)
      const fresh = await refetch()
      // The rows as they are now, or as sent when they can't be read again. Rows changed meanwhile
      // stay, to be saved on top of what was just sent.
      changeRemembered<Cookie[]>('settings.cookiesBase', () => rows)
      changeRemembered<Cookie[] | null>('settings.cookies', current => (current !== edited ? current : fresh.isError ? cookies : null))
      toast.success(t('Cookies saved'))
    } catch (e) {
      reportFailure(t('Couldn\'t save cookies'), e)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-2">
      {rows.length === 0 && <p className="text-xs text-muted-foreground">{t('No cookies')}</p>}
      {rows.map((row, i) => (
        <div key={i} className="grid grid-cols-2 gap-2 rounded-md border p-2">
          <Input {...NO_AUTOFILL} aria-label={t('Cookie domain')} placeholder={t('Domain')} value={row.domain} onChange={(e) => update(i, { domain: e.target.value })} className="h-8 text-sm" />
          <Input {...NO_AUTOFILL} aria-label={t('Cookie path')} placeholder={t('Path')} value={row.path} onChange={(e) => update(i, { path: e.target.value })} className="h-8 text-sm" />
          <Input {...NO_AUTOFILL} aria-label={t('Cookie name')} placeholder={t('Name')} value={row.name} onChange={(e) => update(i, { name: e.target.value })} className="h-8 text-sm" />
          <Input {...NO_AUTOFILL} aria-label={t('Cookie value')} placeholder={t('Value')} value={row.value} onChange={(e) => update(i, { value: e.target.value })} className="h-8 text-sm" />
          <Input {...NO_AUTOFILL}
            aria-label={t('Cookie expiry date')}
            type="date"
            value={dateOf(row.expirationDate)}
            onChange={(e) => update(i, { expirationDate: Math.floor(new Date(e.target.value).getTime() / 1000) || -1 })}
            className="h-8 text-sm"
          />
          <Button type="button" size="sm" variant="ghost" onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 />{t('Remove')}</Button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" onClick={() => setRows([...rows, emptyCookie()])}>
          <Plus className="me-1 size-4" />{' '}{t('Add cookie')}
        </Button>
        <Button type="button" size="sm" disabled={saving} onClick={save}><Save />{t('Save cookies')}</Button>
      </div>
    </div>
  )
}
