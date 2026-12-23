import { memo, useState } from 'react'
import { Clock, Lock, LockOpen, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { canScheduleDelete, scheduleOf, fieldsOf, isPastSchedule, parseScheduleFields, rememberedFields, rememberFields, sharedSchedule, type DeleteSchedule, type ScheduleFields } from '@/lib/scheduledDelete'
import { readStored, writeStored } from '@/lib/storage'
import type { Torrent } from '@/types'
import { t } from '@/i18n'

// Set only while the choice is locked: 'true' or 'false'.
const REMEMBER_KEY = 'qbminimal.deleteFiles'

function rememberedChoice(): boolean | null {
  const stored = readStored(REMEMBER_KEY)
  return stored === 'true' ? true : stored === 'false' ? false : null
}

interface DeleteTorrentsDialogProps {
  // Kept after closing, so the text doesn't vanish while the dialog fades out.
  torrents: Torrent[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: (withFiles: boolean) => void
  onSchedule: (schedule: DeleteSchedule) => void
  onCancelSchedule: () => void
}

// Drawn once: with thousands selected, each tick and key in the dialog would draw them all again.
const TorrentNames = memo(function TorrentNames({ torrents }: { torrents: Torrent[] }) {
  return (
    <ul className="max-h-40 space-y-1 overflow-y-auto text-sm">
      {torrents.map(torrent => <li key={torrent.hash} className="wrap-anywhere">{torrent.name}</li>)}
    </ul>
  )
})

// One dialog for both kinds of delete. Whether files go too starts unticked each time, unless
// the lock keeps the last choice.
// Delete later hands the delete to qBittorrent's seeding limits. It starts unticked, unless every
// torrent already has the same schedule, which it then shows to change or cancel.
export function DeleteTorrentsDialog({ torrents, open, onOpenChange, onConfirm, onSchedule, onCancelSchedule }: DeleteTorrentsDialogProps) {
  const [existing] = useState(() => sharedSchedule(torrents))
  const [withFiles, setWithFiles] = useState(() => existing?.withFiles ?? rememberedChoice() ?? false)
  const [locked, setLocked] = useState(() => rememberedChoice() !== null)
  const [later, setLater] = useState(existing !== null)
  const [fields, setFields] = useState<ScheduleFields>(() => (existing ? fieldsOf(existing) : rememberedFields()))
  const count = torrents.length
  const schedulable = canScheduleDelete(torrents)
  const schedule = later ? parseScheduleFields(fields, withFiles) : null
  const forced = torrents.filter(torrent => torrent.force_start).length
  const past = schedule ? torrents.filter(torrent => isPastSchedule(torrent, schedule)).length : 0
  const scheduled = torrents.some(torrent => scheduleOf(torrent))

  const changeField = (name: keyof ScheduleFields, value: string) => setFields(current => ({ ...current, [name]: value }))
  const submit = () => {
    if (!later) return onConfirm(withFiles)
    if (!schedule) return
    rememberFields(fields)
    onSchedule(schedule)
  }

  const changeFiles = (value: boolean) => {
    setWithFiles(value)
    if (locked) writeStored(REMEMBER_KEY, String(value))
  }
  const toggleLock = () => {
    writeStored(REMEMBER_KEY, locked ? null : String(withFiles))
    setLocked(!locked)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{count === 1 ? t('Delete this torrent?') : t('Delete {count} torrents?', { count })}</DialogTitle>
          <DialogDescription>
            {later
              ? withFiles ? t('Torrent is deleted later; files are deleted.') : t('Torrent is deleted later; files stay on disk.')
              : withFiles ? t('Torrent is deleted; files are deleted.') : t('Torrent is deleted; files stay on disk.')}
          </DialogDescription>
        </DialogHeader>
        <TorrentNames torrents={torrents} />
        <div className="flex items-center gap-1">
          <Checkbox id="delete-files" checked={withFiles} onCheckedChange={(checked) => changeFiles(checked === true)} />
          <label htmlFor="delete-files" className="ps-1 text-sm font-medium">{t('Also delete the downloaded files')}</label>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={locked ? 'size-8 text-foreground' : 'size-8 text-muted-foreground'}
            aria-pressed={locked}
            aria-label={t('Remember this choice')}
            title={locked ? t('Remembered for next time. Click to stop remembering.') : t('Remember this choice for next time')}
            onClick={toggleLock}
          >
            {locked ? <Lock className="size-4" /> : <LockOpen className="size-4" />}
          </Button>
        </div>
        {schedulable && (
          <div className="space-y-3">
            <div className="flex items-center gap-1">
              <Checkbox id="delete-later" checked={later} onCheckedChange={(checked) => setLater(checked === true)} />
              <label htmlFor="delete-later" className="ps-1 text-sm font-medium">{t('Delete later')}</label>
            </div>
            {later && (
              <>
                {/* Enter accepts, as anywhere else in the dialog. */}
                <div className="grid grid-cols-2 gap-2" onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); submit() } }}>
                  <div className="space-y-1">
                    <Label htmlFor="delete-later-days" className="text-xs text-muted-foreground">{t('After seeding (days)')}</Label>
                    {/* Text, as a number field reports nothing for "7,5" where it wants a dot, which would mean no limit. */}
                    <Input id="delete-later-days" inputMode="decimal" placeholder={t('No limit')} value={fields.days} onChange={(e) => changeField('days', e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="delete-later-ratio" className="text-xs text-muted-foreground">{t('Or at ratio')}</Label>
                    <Input id="delete-later-ratio" inputMode="decimal" placeholder={t('No limit')} value={fields.ratio} onChange={(e) => changeField('ratio', e.target.value)} />
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">{t('qBittorrent deletes it when the first is reached, even with this page closed. This replaces its seeding limits.')}</p>
                {!schedule && <p role="alert" className="text-xs text-destructive">{t('Enter days, a ratio, or both.')}</p>}
                {forced > 0 && <p role="alert" className="text-xs text-destructive">{count === 1 ? t('qBittorrent deletes nothing on Force start. Turn it off for this torrent to go.') : t('qBittorrent deletes nothing on Force start, so these wait until it\'s off: {count}', { count: forced })}</p>}
                {past > 0 && <p role="alert" className="text-xs text-destructive">{count === 1 ? t('This torrent is already past that and is deleted right away.') : t('Already past that, so deleted right away: {count}', { count: past })}</p>}
              </>
            )}
          </div>
        )}
        <DialogFooter>
          {scheduled && <Button variant="outline" className="sm:me-auto" onClick={onCancelSchedule}>{t('Cancel scheduled delete')}</Button>}
          <Button variant="outline" onClick={() => onOpenChange(false)}>{t('Cancel')}</Button>
          {later
            ? <Button variant="destructive" disabled={!schedule} onClick={submit}><Clock />{existing ? t('Update schedule') : t('Schedule delete')}</Button>
            : <Button variant="destructive" onClick={submit}><Trash2 />{withFiles ? t('Delete with files') : t('Delete')}</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
