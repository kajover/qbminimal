import { useEffect, useEffectEvent, useRef, useState, type DragEvent, type FormEvent, type ReactNode } from 'react'
import { SectionNav } from '@/components/SectionNav'
import { ChevronDown, ChevronRight, FileDown, ListChecks, Loader2, Plus, RefreshCw, Upload, X } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { FIT_PAGE } from '@/lib/pageScroll'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { PageHeader } from '@/components/PageHeader'
import { FreeSpaceHint } from './FreeSpaceHint'
import { PathInput } from './PathInput'
import { Checkbox } from '@/components/ui/checkbox'
import { TorrentFilePicker } from './TorrentFilePicker'
import { Input, Textarea } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useCategories, useFindTorrent, usePreferences, useTags, useWebApiVersion } from '@/hooks/useApi'
import { supportsFeature } from '@/lib/apiVersion'
import { toast, reportFailure } from '@/hooks/use-toast'
import { hasStatus, qbitClient } from '@/lib/api'
import {
  DEFAULT_ADD_OPTIONS,
  buildAddParams,
  defaultSavePath,
  describeAddResult,
  magnetHash,
  parseLinks,
  readMetadata,
  type AddTorrentOptions,
  type TorrentMetadata,
} from '@/lib/addTorrent'
import { recentPaths, rememberPath } from '@/lib/recentPaths'
import { onIncoming, takeIncoming } from '@/lib/incoming'
import { isIOS } from '@/lib/platform'
import { submitOnModEnter } from '@/lib/shortcutKeys'
import { readStored, writeStored } from '@/lib/storage'
import { TorrentCreator } from './TorrentCreator'
import { useRemembered } from '@/hooks/useRemembered'
import { createSignal } from '@/lib/signal'
import { useWhileShown } from '@/hooks/useWhileShown'
import { t } from '@/i18n'

const selectClass = 'border-input dark:bg-input/30 h-9 w-full rounded-md border bg-transparent px-2 text-sm'
const METADATA_POLL_MS = 1500
const METADATA_TIMEOUT_MS = 60000
const METADATA_DEBOUNCE_MS = 600
const REREAD_TIMEOUT_MS = 20000

// qBittorrent's answer to a file choice for a torrent whose file list it doesn't hold.
const isForgottenFileList = (error: unknown) => error instanceof Error && error.message.includes('filePriorities')

// `aside` sits at the end of the label's line, so a note that loads later doesn't move the form.
// Beside another field, a label that wraps to more lines keeps the fields on one level: the
// label stays on top and the field at the bottom of the row.
function Field({ label, htmlFor, aside, children }: { label: string; htmlFor: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col justify-between gap-1">
      <div className="flex items-baseline justify-between gap-2">
        <Label htmlFor={htmlFor} className="text-xs text-muted-foreground">{label}</Label>
        {aside}
      </div>
      <div className="space-y-1">{children}</div>
    </div>
  )
}

function TriSelect({ id, value, onChange, labels }: { id: string; value: string; onChange: (value: '' | 'true' | 'false') => void; labels: [string, string, string] }) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value as '' | 'true' | 'false')} className={selectClass}>
      <option value="">{labels[0]}</option>
      <option value="true">{labels[1]}</option>
      <option value="false">{labels[2]}</option>
    </select>
  )
}

function CheckField({ id, label, checked, onChange }: { id: string; label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <div className="flex items-center gap-2">
      <Checkbox id={id} checked={checked} onCheckedChange={(value) => onChange(!!value)} />
      <Label htmlFor={id} className="text-sm font-normal">{label}</Label>
    </div>
  )
}

// The save path, suggesting the last ones used and the categories' folders. Empty, it shows where
// qBittorrent puts the torrent by itself.
function SavePathField({ value, onChange, category, autoTMM }: { value: string; onChange: (value: string) => void; category: string; autoTMM: AddTorrentOptions['autoTMM'] }) {
  const { data: prefs } = usePreferences()
  const { data: categories } = useCategories()
  const defaultPath = defaultSavePath(prefs, category, categories?.[category]?.savePath, autoTMM)
  const known = [...recentPaths(), defaultPath, ...Object.values(categories ?? {}).map(({ savePath }) => savePath ?? '').sort()]
  return (
    <Field label={t('Save path (blank = default)')} htmlFor="add-save-path" aside={<FreeSpaceHint path={value.trim() || defaultPath} />}>
      <PathInput id="add-save-path" value={value} onChange={onChange} placeholder={defaultPath} known={known} />
    </Field>
  )
}

// The save path and category of the last torrents added, kept on this device, so the next ones
// go to the same place.
const LAST_PLACE_KEY = 'qbminimal.addPlace'
function lastPlace(): Pick<AddTorrentOptions, 'savePath' | 'category'> {
  try {
    const saved: unknown = JSON.parse(readStored(LAST_PLACE_KEY) ?? 'null')
    const place = saved && typeof saved === 'object' ? saved as Record<string, unknown> : {}
    return {
      savePath: typeof place.savePath === 'string' ? place.savePath : DEFAULT_ADD_OPTIONS.savePath,
      category: typeof place.category === 'string' ? place.category : DEFAULT_ADD_OPTIONS.category,
    }
  } catch {
    return { savePath: DEFAULT_ADD_OPTIONS.savePath, category: DEFAULT_ADD_OPTIONS.category }
  }
}
const rememberPlace = ({ savePath, category }: AddTorrentOptions) =>
  writeStored(LAST_PLACE_KEY, savePath || category ? JSON.stringify({ savePath, category }) : null)

// What was entered stays while other pages are open, until it's added or cleared.
const EMPTY_DRAFT = { links: '', files: [] as File[], options: { ...DEFAULT_ADD_OPTIONS, ...lastPlace() }, showOptions: false, metadata: null as TorrentMetadata | null, metadataSource: null as string | null, priorities: [] as number[] }
let draft = EMPTY_DRAFT
// The form that added something may be closed by the time qBittorrent answers, and another one open.
const draftCleared = createSignal()

// The fields and options for adding torrents, on the Add page and in the dialog the torrent list's
// + button opens. Both share what was entered (see draft above). `onAdded` runs after a success.
function AddTorrentForm({ onAdded }: { onAdded?: () => void }) {
  const whileShown = useWhileShown()
  const queryClient = useQueryClient()
  const findTorrent = useFindTorrent()
  const { data: categories } = useCategories()
  const { data: tags } = useTags()
  const { data: prefs } = usePreferences()
  const [links, setLinks] = useState(draft.links)
  const [files, setFiles] = useState<File[]>(draft.files)
  const [options, setOptions] = useState<AddTorrentOptions>(draft.options)
  const [showOptions, setShowOptions] = useState(draft.showOptions)
  const [adding, setAdding] = useState(false)
  const [dragging, setDragging] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Choosing files before adding only works for a single link, as qBittorrent requires.
  const [metadata, setMetadata] = useState<TorrentMetadata | null>(draft.metadata)
  const [metadataSource, setMetadataSource] = useState<string | null>(draft.metadataSource)
  const [priorities, setPriorities] = useState<number[]>(draft.priorities)
  const [fetchingMetadata, setFetchingMetadata] = useState(false)
  const [metadataError, setMetadataError] = useState<string | null>(null)
  const fetchRun = useRef(0)
  const { data: webApiVersion } = useWebApiVersion()
  const metadataSupported = supportsFeature(webApiVersion, 'metadata')
  const canCancelLookup = supportsFeature(webApiVersion, 'cancelMetadata')

  const linkList = parseLinks(links)
  const sourceCount = linkList.length + files.length
  // qBittorrent can apply a file choice to one torrent at a time, from a link or a .torrent file.
  const singleSource = linkList.length === 1 && files.length === 0 ? linkList[0] : linkList.length === 0 && files.length === 1 ? files[0] : null
  const canChooseFiles = singleSource !== null
  const sourceKey = typeof singleSource === 'string' ? singleSource : singleSource ? `file:${singleSource.name}:${singleSource.size}` : null
  // The file choice belongs to the source it was read from.
  const activeMetadata = metadata && metadataSource === sourceKey && canChooseFiles ? metadata : null

  // Stops a running file-list request when the page closes.
  useEffect(() => () => { fetchRun.current++ }, [])
  useEffect(() => {
    draft = { links, files, options, showOptions, metadata, metadataSource, priorities }
  }, [links, files, options, showOptions, metadata, metadataSource, priorities])

  const clearEntry = () => {
    fetchRun.current++
    setLinks('')
    setFiles([])
    setMetadata(null)
    setMetadataSource(null)
    setPriorities([])
    setOptions(prev => ({ ...prev, rename: '' }))
    if (fileInputRef.current) fileInputRef.current.value = ''
    // Cleared at once too: the dialog closes after adding, before the effect above would run.
    draft = { ...draft, links: '', files: [], options: { ...draft.options, rename: '' }, metadata: null, metadataSource: null, priorities: [] }
    draftCleared.notify()
  }

  // Clears what was just added. A link or file put in while qBittorrent was still answering stays.
  const clearAdded = () => {
    const links = draft.links.split('\n').filter(line => !linkList.includes(line.trim())).join('\n')
    const left = draft.files.filter(file => !files.includes(file))
    if (!links.trim() && !left.length) return clearEntry()
    setLinks(links)
    setFiles(left)
    // The new name was for the torrent just added.
    setOptions(prev => ({ ...prev, rename: '' }))
    draft = { ...draft, links, files: left, options: { ...draft.options, rename: '' } }
    draftCleared.notify()
  }
  useEffect(() => draftCleared.subscribe(() => {
    setLinks(draft.links)
    setFiles(draft.files)
    setOptions(draft.options)
  }), [])

  const set = <K extends keyof AddTorrentOptions>(key: K, value: AddTorrentOptions[K]) => setOptions(prev => ({ ...prev, [key]: value }))

  const keepFiles = (torrents: File[]) =>
    setFiles(prev => [...prev, ...torrents.filter(file => !prev.some(p => p.name === file.name && p.size === file.size))])
  const addFiles = (list: FileList | null) => {
    const torrents = Array.from(list ?? []).filter(file => file.name.toLowerCase().endsWith('.torrent'))
    if (list?.length && torrents.length < list.length) toast.error(t('Only .torrent files can be added'))
    keepFiles(torrents)
  }

  // Files dropped elsewhere on the page and magnet links opened with the app land here.
  useEffect(() => {
    const take = () => {
      const incoming = takeIncoming()
      if (incoming.links.length) setLinks(prev => [prev.trim(), ...incoming.links].filter(Boolean).join('\n'))
      if (incoming.files.length) keepFiles(incoming.files)
    }
    take()
    return onIncoming(take)
  }, [])

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    addFiles(e.dataTransfer.files)
  }

  // qBittorrent keeps looking for a magnet link's file list on its own until it's told to stop.
  const cancelLookup = (source: string | File | null) => {
    if (typeof source === 'string' && canCancelLookup) void qbitClient.cancelFetchMetadata(source).catch(() => undefined)
  }
  const stopFetching = () => {
    fetchRun.current++
    setFetchingMetadata(false)
    setMetadataError(t('Stopped'))
    cancelLookup(singleSource)
  }
  const saveTorrentFile = async () => {
    if (typeof singleSource !== 'string' || !activeMetadata) return
    try {
      const url = URL.createObjectURL(await qbitClient.saveMetadata(singleSource))
      const link = document.createElement('a')
      link.href = url
      link.download = `${activeMetadata.name.replace(/[\\/:*?"<>|]/g, '_') || activeMetadata.hash || 'torrent'}.torrent`
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) {
      reportFailure(t('Couldn\'t save the .torrent file'), error)
    }
  }

  const fetchFileList = async () => {
    const run = ++fetchRun.current
    setFetchingMetadata(true)
    setMetadata(null)
    setMetadataError(null)
    const started = Date.now()
    if (singleSource instanceof File) {
      try {
        // qBittorrent reads the file and keeps it, so it can be added by hash with the chosen files.
        const [parsed] = await qbitClient.parseMetadata([singleSource])
        const found = readMetadata(parsed)
        const hash = (parsed as { hash?: string } | undefined)?.hash
        if (fetchRun.current !== run) return
        if (!found || !hash) throw new Error(t('qBittorrent didn\'t return the file list'))
        setMetadata({ ...found, hash })
        setMetadataSource(sourceKey)
        setPriorities(found.files.map(() => 1))
      } catch (error) {
        if (fetchRun.current !== run) return
        const message = error instanceof Error ? error.message : ''
        setMetadataError(hasStatus(error, 404) ? t('This needs qBittorrent 5.2 or newer.') : message || t('Couldn\'t read the .torrent file'))
      } finally {
        if (fetchRun.current === run) setFetchingMetadata(false)
      }
      return
    }
    const source = linkList[0]
    try {
      while (fetchRun.current === run) {
        const body = await qbitClient.fetchMetadata(source)
        const found = readMetadata(body)
        if (fetchRun.current !== run) return
        if (found) {
          const hash = (body as { hash?: string }).hash
          setMetadata(hash ? { ...found, hash } : found)
          setMetadataSource(source)
          setPriorities(found.files.map(() => 1))
          return
        }
        if (Date.now() - started > METADATA_TIMEOUT_MS) {
          cancelLookup(source)
          setMetadataError(t('Couldn\'t get the file list in time. A magnet link needs peers to share it. You can still add the torrent without choosing files.'))
          return
        }
        await new Promise(resolve => setTimeout(resolve, METADATA_POLL_MS))
      }
    } catch (error) {
      if (fetchRun.current !== run) return
      const message = error instanceof Error ? error.message : ''
      setMetadataError(hasStatus(error, 404) ? t('This needs qBittorrent 5.2 or newer.') : message || t('Couldn\'t get the file list'))
    } finally {
      if (fetchRun.current === run) setFetchingMetadata(false)
    }
  }

  // Looks up the file list on its own once the single source stops changing.
  // An Effect Event, so the timer below always runs the latest fetchFileList without restarting.
  // A file list kept from before another page was opened isn't looked up again.
  const fetchLatest = useEffectEvent(() => { if (!activeMetadata) void fetchFileList() })
  // A new source clears the last lookup's state while rendering, before the effect starts the next.
  const lookupKey = `${metadataSupported}|${sourceKey}`
  const [lookupFor, setLookupFor] = useState(lookupKey)
  if (lookupFor !== lookupKey) {
    setLookupFor(lookupKey)
    setFetchingMetadata(false)
    setMetadataError(null)
  }
  useEffect(() => {
    fetchRun.current++
    if (!metadataSupported || !sourceKey) return
    const timer = setTimeout(fetchLatest, METADATA_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [sourceKey, metadataSupported])

  // Has qBittorrent read the single source's file list again, so a file choice can go with it.
  const rereadFileList = async (fileCount: number) => {
    const matches = (body: unknown) => readMetadata(body)?.files.length === fileCount
    try {
      if (singleSource instanceof File) return matches((await qbitClient.parseMetadata([singleSource]))[0])
      const started = Date.now()
      while (Date.now() - started < REREAD_TIMEOUT_MS) {
        if (matches(await qbitClient.fetchMetadata(linkList[0]))) return true
        await new Promise(resolve => setTimeout(resolve, METADATA_POLL_MS))
      }
    } catch {
      // Treated as not read; the add's own error is shown.
    }
    return false
  }

  // The hashes of the .torrent files, to name the ones already in the list. Older versions can't tell.
  const fileHashes = async () => {
    if (!files.length || !metadataSupported) return []
    try {
      return (await qbitClient.parseMetadata(files)).flatMap(parsed => (parsed as { hash?: string } | null)?.hash ?? [])
    } catch {
      return []
    }
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (sourceCount === 0) {
      toast.error(t('Add a link or a .torrent file'))
      return
    }
    // A .torrent read for its file list is added by hash, which picks up the copy qBittorrent kept.
    const addByHash = activeMetadata?.hash && singleSource instanceof File ? activeMetadata.hash : null
    const params = buildAddParams({ ...options, category }, addByHash ? [addByHash] : linkList, sourceCount)
    if (typeof params === 'string') {
      toast.error(params)
      return
    }
    if (activeMetadata && priorities.every(priority => priority === 0)) {
      toast.error(t('Choose at least one file to download'))
      return
    }

    // Every file at normal priority is what qBittorrent does anyway, so that choice isn't sent.
    const chosen = activeMetadata && priorities.some(priority => priority !== 1) ? priorities : undefined
    const add = () => qbitClient.addTorrents(params, addByHash ? [] : files, chosen)

    // qBittorrent turns away a torrent it already has, saying only "Conflict", so that's checked first.
    const sourceHashes = [
      ...(activeMetadata?.hash ? [activeMetadata.hash] : []),
      ...linkList.map(magnetHash).filter((hash): hash is string => !!hash),
    ]
    const existing = [...new Set(sourceHashes)].flatMap(hash => findTorrent(hash) ?? [])
    if (existing.length && existing.length === sourceCount) {
      toast.error(t('Already in your list'), { description: existing.join(', ') })
      return
    }

    setAdding(true)
    try {
      let result: unknown
      try {
        result = await add()
      } catch (error) {
        // qBittorrent takes a file choice only while it still holds the file list it read, which it
        // forgets once that link is added (even when that fails) and on a new sign-in. Read it again
        // and retry once.
        if (!chosen || !isForgottenFileList(error) || !(await rereadFileList(chosen.length))) throw error
        result = await add()
      }
      const { ok, message } = describeAddResult(result, sourceCount)
      if (ok) {
        toast.success(message)
        rememberPlace({ ...options, category })
        rememberPath(options.savePath)
        clearAdded()
        if (onAdded) whileShown(onAdded)
      } else {
        toast.error(message)
      }
      queryClient.invalidateQueries({ queryKey: ['torrents'] })
    } catch (error) {
      const message = error instanceof Error ? error.message : ''
      // Still refused after reading the list again: qBittorrent keeps none for a torrent it already has.
      if (isForgottenFileList(error)) setMetadata(null)
      // 409 means qBittorrent added none of them, mostly because it already has them.
      const refused = hasStatus(error, 409) ? [...sourceHashes, ...await fileHashes()] : []
      const known = [...new Set(refused)].flatMap(hash => findTorrent(hash) ?? [])
      if (known.length) {
        toast.error(t('Already in your list'), { description: known.join(', ') })
        return
      }
      toast.error(t('Couldn\'t add the torrent'), {
        description: isForgottenFileList(error) ? t('qBittorrent no longer has this torrent\'s file list. It may already be in your list; otherwise choose its files again, or add it without choosing.') : hasStatus(error, 409) ? t('qBittorrent rejected it. It may already be in your list, or the link may be invalid.') : message || undefined,
      })
    } finally {
      setAdding(false)
    }
  }

  const categoryNames = Object.keys(categories ?? {}).sort()
  // A remembered category deleted since is left out, rather than sent to qBittorrent.
  const category = categories && !categoryNames.includes(options.category) ? '' : options.category

  return (
          <form onSubmit={submit} className="flex min-h-0 flex-col gap-4">
            <Field label={t('Magnet or torrent links, one per line')} htmlFor="add-links">
              <div className="relative">
                {/* Its own × below also clears the chosen files, so the field's is left out. */}
                <Textarea
                  id="add-links"
                  clearable={false}
                  rows={3}
                  value={links}
                  onChange={(e) => setLinks(e.target.value)}
                  onKeyDown={submitOnModEnter}
                  placeholder={t('magnet:?xt=...')}
                  className="pe-9 text-sm"
                />
                {sourceCount > 0 && (
                  // Clears the links and files, which otherwise stay while other pages are open.
                  <Button type="button" variant="ghost" size="icon" className="absolute end-1 top-1 size-7 text-muted-foreground" aria-label={t('Clear links and files')} title={t('Clear links and files')} onClick={clearEntry}>
                    <X className="size-4" />
                  </Button>
                )}
              </div>
            </Field>

            <div
              onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              className={`space-y-2 rounded-md border border-dashed p-3 text-sm ${dragging ? 'border-primary bg-muted' : ''}`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => fileInputRef.current?.click()}>
                  <Upload className="me-2 size-4" />
                  {t('Choose .torrent files')}
                </Button>
                <span className="text-xs text-muted-foreground max-sm:hidden">{t('or drop them here')}</span>
                {/* iOS Files can grey out every torrent with an accept filter. addFiles checks the extension. */}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={isIOS() ? undefined : '.torrent,application/x-bittorrent'}
                  multiple
                  className="hidden"
                  aria-label={t('Torrent files')}
                  onChange={(e) => {
                    addFiles(e.currentTarget.files)
                    // Let the same file be picked again after removing it.
                    e.currentTarget.value = ''
                  }}
                />
              </div>
              {files.length > 0 && (
                <ul className="space-y-1">
                  {files.map(file => (
                    <li key={`${file.name}-${file.size}`} className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate" title={file.name}>{file.name}</span>
                      <Button type="button" variant="ghost" size="icon" className="size-6" aria-label={t('Remove {name}', { name: file.name })} onClick={() => setFiles(prev => prev.filter(f => f !== file))}>
                        <X className="size-3" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {canChooseFiles && (
              // The part of the form that gives way so the whole form fits the window. It scrolls as
              // one, so a long torrent name scrolls away with the files instead of crowding them out;
              // with the list open it keeps 10rem when the window is short.
              <div className="relative flex min-h-0 flex-col gap-2 overflow-y-auto rounded-md border p-3 text-sm has-[[role=list]]:min-h-40">
                {!activeMetadata ? (
                  <div className="flex flex-wrap items-center gap-2" aria-live="polite">
                    {fetchingMetadata ? (
                      <>
                        <Loader2 className="size-4 animate-spin" />
                        <span>{t('Getting file list...')}</span>
                        <Button type="button" size="sm" variant="ghost" onClick={stopFetching}>{t('Cancel')}</Button>
                        {!(singleSource instanceof File) && <span className="w-full text-xs text-muted-foreground">{t('A magnet link needs peers to share the file list.')}</span>}
                      </>
                    ) : (
                      <>
                        {metadataError && <span className="text-xs text-destructive">{metadataError}</span>}
                        <Button type="button" size="sm" variant="outline" onClick={fetchFileList}>
                          {metadataError ? <RefreshCw /> : <ListChecks />}
                          {metadataError ? t('Retry') : t('Choose files first')}
                        </Button>
                        {!metadataError && <span className="text-xs text-muted-foreground">{singleSource instanceof File ? t('Optional.') : t('Optional. Magnet links need peers to share the list.')}</span>}
                      </>
                    )}
                  </div>
                ) : (
                  <>
                    {/* A magnet link's .torrent, now that qBittorrent has it, to keep or share. */}
                    {typeof singleSource === 'string' && (
                      <Button type="button" size="sm" variant="outline" className="self-start" onClick={saveTorrentFile}><FileDown />{t('Save .torrent file')}</Button>
                    )}
                    <TorrentFilePicker metadata={activeMetadata} priorities={priorities} onChange={setPriorities} />
                  </>
                )}
              </div>
            )}

            <Button type="button" variant="ghost" size="sm" className="-ms-1.5 self-start has-[>svg]:ps-1.5" aria-expanded={showOptions} onClick={() => setShowOptions(!showOptions)}>
              {showOptions ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4 rtl:rotate-180" />}
              {t('More options')}
            </Button>

            {showOptions && (
              <div className="space-y-3 rounded-md border p-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label={t('Category')} htmlFor="add-category">
                    <select id="add-category" value={category} onChange={(e) => set('category', e.target.value)} className={selectClass}>
                      <option value="">{t('No category')}</option>
                      {categoryNames.map(name => <option key={name} value={name}>{name}</option>)}
                    </select>
                  </Field>
                  <Field label={t('Tags, separated by commas')} htmlFor="add-tags">
                    <Input id="add-tags" list="add-tag-list" value={options.tags} onChange={(e) => set('tags', e.target.value)} className="h-9" />
                    <datalist id="add-tag-list">{(tags ?? []).map(tag => <option key={tag} value={tag} />)}</datalist>
                  </Field>
                </div>

                <SavePathField value={options.savePath} onChange={(value) => set('savePath', value)} category={category} autoTMM={options.autoTMM} />

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label={t('When added')} htmlFor="add-start">
                    <TriSelect id="add-start" value={options.start} onChange={(value) => set('start', value)} labels={[t('qBittorrent\'s default'), t('Start'), t('Don\'t start')]} />
                  </Field>
                  <Field label={t('Stop when')} htmlFor="add-stop-condition">
                    <select id="add-stop-condition" value={options.stopCondition} disabled={options.start === 'false'} onChange={(e) => set('stopCondition', e.target.value as AddTorrentOptions['stopCondition'])} className={selectClass}>
                      <option value="None">{t('Never')}</option>
                      <option value="MetadataReceived">{t('Metadata is received')}</option>
                      <option value="FilesChecked">{t('Files are checked')}</option>
                    </select>
                  </Field>
                  <Field label={t('Content layout')} htmlFor="add-layout">
                    <select id="add-layout" value={options.contentLayout} onChange={(e) => set('contentLayout', e.target.value as AddTorrentOptions['contentLayout'])} className={selectClass}>
                      <option value="">{t('qBittorrent\'s default')}</option>
                      <option value="Original">{t('Original')}</option>
                      <option value="Subfolder">{t('Create subfolder')}</option>
                      <option value="NoSubfolder">{t('Don\'t create subfolder')}</option>
                    </select>
                  </Field>
                  <Field label={t('Automatic management')} htmlFor="add-auto-tmm">
                    <TriSelect id="add-auto-tmm" value={options.autoTMM} onChange={(value) => set('autoTMM', value)} labels={[t('qBittorrent\'s default'), t('On'), t('Off')]} />
                  </Field>
                  <Field label={t('Add to top of queue')} htmlFor="add-queue-top">
                    <TriSelect id="add-queue-top" value={options.addToTopOfQueue} onChange={(value) => set('addToTopOfQueue', value)} labels={[t('qBittorrent\'s default'), t('Yes'), t('No')]} />
                  </Field>
                  <Field label={t('Separate folder for incomplete files')} htmlFor="add-use-download-path">
                    <TriSelect id="add-use-download-path" value={options.useDownloadPath} onChange={(value) => set('useDownloadPath', value)} labels={[t('qBittorrent\'s default'), t('Yes'), t('No')]} />
                  </Field>
                </div>

                {options.useDownloadPath === 'true' && (
                  <Field label={t('Folder for incomplete files (blank = default)')} htmlFor="add-download-path">
                    <PathInput id="add-download-path" value={options.downloadPath} onChange={(value) => set('downloadPath', value)} placeholder={typeof prefs?.temp_path === 'string' ? prefs.temp_path : ''} known={[]} />
                  </Field>
                )}

                {/* A name already typed stays in sight with more torrents, so it can be taken out. */}
                {(sourceCount <= 1 || options.rename.trim() !== '') && (
                  <Field label={t('Rename torrent (blank = keep its name)')} htmlFor="add-rename">
                    <Input id="add-rename" value={options.rename} onChange={(e) => set('rename', e.target.value)} className="h-9" />
                  </Field>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <Field label={t('Download limit (KiB/s)')} htmlFor="add-dl-limit">
                    <Input id="add-dl-limit" type="number" min={0} placeholder={t('No limit')} value={options.dlLimitKiB} onChange={(e) => set('dlLimitKiB', e.target.value)} className="h-9" />
                  </Field>
                  <Field label={t('Upload limit (KiB/s)')} htmlFor="add-up-limit">
                    <Input id="add-up-limit" type="number" min={0} placeholder={t('No limit')} value={options.upLimitKiB} onChange={(e) => set('upLimitKiB', e.target.value)} className="h-9" />
                  </Field>
                </div>

                <Field label={t('Seeding limits')} htmlFor="add-share-mode">
                  <select id="add-share-mode" value={options.shareLimits.mode} onChange={(e) => set('shareLimits', { ...options.shareLimits, mode: e.target.value as AddTorrentOptions['shareLimits']['mode'] })} className={selectClass}>
                    <option value="global">{t('qBittorrent\'s global limits')}</option>
                    <option value="none">{t('No limit')}</option>
                    <option value="custom">{t('Custom limits')}</option>
                  </select>
                </Field>
                {options.shareLimits.mode === 'custom' && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <Field label={t('Ratio')} htmlFor="add-ratio">
                      <Input id="add-ratio" type="number" min={0} step="any" placeholder={t('No limit')} value={options.shareLimits.ratio} onChange={(e) => set('shareLimits', { ...options.shareLimits, ratio: e.target.value })} className="h-9" />
                    </Field>
                    <Field label={t('Seeding time (minutes)')} htmlFor="add-seeding-time">
                      <Input id="add-seeding-time" type="number" min={0} step={1} placeholder={t('No limit')} value={options.shareLimits.seedingMinutes} onChange={(e) => set('shareLimits', { ...options.shareLimits, seedingMinutes: e.target.value })} className="h-9" />
                    </Field>
                    <Field label={t('Inactive time (minutes)')} htmlFor="add-inactive-time">
                      <Input id="add-inactive-time" type="number" min={0} step={1} placeholder={t('No limit')} value={options.shareLimits.inactiveMinutes} onChange={(e) => set('shareLimits', { ...options.shareLimits, inactiveMinutes: e.target.value })} className="h-9" />
                    </Field>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <CheckField id="add-skip-check" label={t('Skip hash check')} checked={options.skipChecking} onChange={(value) => set('skipChecking', value)} />
                  <CheckField id="add-sequential" label={t('Sequential download')} checked={options.sequentialDownload} onChange={(value) => set('sequentialDownload', value)} />
                  <CheckField id="add-first-last" label={t('First and last pieces first')} checked={options.firstLastPiecePrio} onChange={(value) => set('firstLastPiecePrio', value)} />
                  <CheckField id="add-forced" label={t('Force start')} checked={options.forced} onChange={(value) => set('forced', value)} />
                </div>
              </div>
            )}

            {/* Enter adds a line for another link, so Ctrl or ⌘ and Enter adds them. */}
            <Button type="submit" className="w-full" disabled={adding} title={t('Ctrl or ⌘ and Enter')}>
              {adding ? <Loader2 className="me-2 size-4 animate-spin" /> : <Plus />}
              {sourceCount > 1 ? t('Add {sourceCount} torrents', { sourceCount }) : t('Add torrent')}
            </Button>
          </form>
  )
}

// The two parts of the page, picked like the RSS and Settings sections.
const SECTIONS = [
  { id: 'add', get title() { return t('Add torrents') } },
  { id: 'create', get title() { return t('Create a torrent') } },
] as const

export function AddTorrentView() {
  const [section, setSection] = useRemembered<'add' | 'create'>('add.section', 'add')
  return (
    <div className={section === 'add' ? FIT_PAGE : 'space-y-4'}>
      <PageHeader title={t('Add')} />
      <SectionNav label={t('Add sections')} sections={SECTIONS} current={section} onChange={setSection} />
      {section === 'add' ? (
        // Held to the window, so an opened file list scrolls inside the form instead of the page.
        <Card className="min-h-0">
          <CardContent className="flex min-h-0 flex-col overflow-y-auto">
            <AddTorrentForm />
          </CardContent>
        </Card>
      ) : <TorrentCreator />}
    </div>
  )
}

// The same form over the torrent list, without creating torrents, closing once they're added.
export function AddTorrentDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} className="flex max-h-[90dvh] flex-col sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t('Add torrents')}</DialogTitle>
        </DialogHeader>
        {/* As on the page: an opened file list scrolls, the rest of the form stays in sight. */}
        <div className="-mx-1 flex min-h-0 flex-col overflow-y-auto px-1">
          {open && <AddTorrentForm onAdded={() => onOpenChange(false)} />}
        </div>
      </DialogContent>
    </Dialog>
  )
}
