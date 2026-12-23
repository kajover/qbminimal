import { type FormEvent } from 'react'
import { Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useTorrentAction } from '@/hooks/useApi'
import { toast } from '@/hooks/use-toast'
import { useFollowedField } from '@/hooks/useFollowedField'
import { qbitClient } from '@/lib/api'
import { getShareLimitForm, parseShareLimits, type LimitBox, type ShareLimitForm, type ShareLimitMode } from '@/lib/shareLimits'
import type { Torrent } from '@/types'
import { cn } from '@/lib/utils'
import { t } from '@/i18n'

export const selectClass = 'border-input dark:bg-input/30 h-7 w-full rounded-md border bg-transparent px-2 text-xs'

const REMOVAL_WARNINGS: Record<string, string> = {
  get Remove() { return t('qBittorrent will remove this torrent without asking once a limit is reached, or right away if it\'s already past one. Its files are kept.') },
  get RemoveWithContent() { return t('qBittorrent will remove this torrent and permanently delete its files without asking once a limit is reached, or right away if it\'s already past one.') },
}

// Follows the torrent until something is changed here, so a change isn't overwritten.
export function ShareLimitsForm({ torrent, className }: { torrent: Torrent; className?: string }) {
  const action = useTorrentAction()
  const limitsField = useFollowedField(getShareLimitForm(torrent))
  const { value: form, set: setForm } = limitsField
  // Older qBittorrent versions don't report this setting, so it can't be shown or kept.
  const supportsAction = torrent.share_limit_action !== undefined

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const limits = parseShareLimits(form)
    if (!limits) {
      toast.error(t('Check the seeding limits'), { description: t('Use 0 or higher, with whole minutes. Leave a box blank for no limit.') })
      return
    }
    action.mutateAsync({
      work: () => qbitClient.setShareLimits([torrent.hash], limits),
      failed: t('Failed to save seeding limits'),
    }).then(() => { toast.success(t('Seeding limits saved')); limitsField.saved(form) }, () => undefined)
  }

  return (
    <form onSubmit={submit} className={cn('space-y-2', className)}>
      <div className="space-y-1">
        <Label htmlFor="torrent-share-mode" className="text-xs text-muted-foreground">{t('Seeding limits')}</Label>
        {/* Saved from beside the choice, like the fields above. As wide as they are on phones; elsewhere only as wide as its longest choice. */}
        <div className="flex gap-2">
          <select
            id="torrent-share-mode"
            value={form.mode}
            onChange={(e) => setForm({ ...form, mode: e.target.value as ShareLimitMode })}
            className={cn(selectClass, 'w-full min-w-0 flex-1 @md:w-auto @md:max-w-full @md:flex-none')}
          >
            <ShareModeOptions />
          </select>
          <Button type="submit" size="sm" variant="outline" className="h-7 shrink-0 gap-1 px-2 text-xs [&_svg:not([class*=size-])]:size-3.5" disabled={action.isPending}><Check />{t('Save')}</Button>
        </div>
      </div>

      {form.mode === 'custom' && <ShareLimitDetails idPrefix="torrent-share" form={form} onChange={setForm} supportsAction={supportsAction} warnings={REMOVAL_WARNINGS} />}
    </form>
  )
}

// A form's own limits and what happens at them, shown when it has custom limits. Torrents and
// categories share it.
export function ShareLimitDetails({ idPrefix, form, onChange, supportsAction, warnings, roomy }: {
  idPrefix: string
  // Fields as tall as a dialog's, rather than the details' small ones.
  roomy?: boolean
  form: ShareLimitForm
  onChange: (form: ShareLimitForm) => void
  supportsAction: boolean
  warnings: Record<string, string>
}) {
  const warning = warnings[form.action]
  // A blank box that follows qBittorrent's global value says so.
  const blank = (box: LimitBox) => (form.inherited?.includes(box) ? t('Default') : t('No limit'))
  const field = roomy ? 'h-9 text-sm' : 'h-7 text-xs'
  return (
    <>
      <div className="grid grid-cols-1 gap-2 @md:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor={`${idPrefix}-ratio`} className="text-xs text-muted-foreground">{t('Ratio')}</Label>
          <Input id={`${idPrefix}-ratio`} type="number" min={0} step="any" placeholder={blank('ratio')} value={form.ratio} onChange={(e) => onChange({ ...form, ratio: e.target.value })} className={field} />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${idPrefix}-seeding`} className="text-xs text-muted-foreground">{t('Seeding time (minutes)')}</Label>
          <Input id={`${idPrefix}-seeding`} type="number" min={0} step={1} placeholder={blank('seedingMinutes')} value={form.seedingMinutes} onChange={(e) => onChange({ ...form, seedingMinutes: e.target.value })} className={field} />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${idPrefix}-inactive`} className="text-xs text-muted-foreground">{t('Inactive time (minutes)')}</Label>
          <Input id={`${idPrefix}-inactive`} type="number" min={0} step={1} placeholder={blank('inactiveMinutes')} value={form.inactiveMinutes} onChange={(e) => onChange({ ...form, inactiveMinutes: e.target.value })} className={field} />
        </div>
      </div>

      {supportsAction && (
        <div className="space-y-1">
          <Label htmlFor={`${idPrefix}-action`} className="text-xs text-muted-foreground">{t('When a limit is reached')}</Label>
          <select
            id={`${idPrefix}-action`}
            value={form.action}
            onChange={(e) => onChange({ ...form, action: e.target.value })}
            className={cn(selectClass, roomy && field)}
          >
            <option value="Default">{t('qBittorrent\'s default')}</option>
            <option value="Stop">{t('Stop the torrent')}</option>
            <option value="EnableSuperSeeding">{t('Switch to super seeding')}</option>
            <option value="Remove">{t('Remove the torrent, keep its files')}</option>
            <option value="RemoveWithContent">{t('Remove the torrent and delete its files')}</option>
          </select>
        </div>
      )}

      {form.limitsMode !== undefined && (
        <div className="space-y-1">
          <Label htmlFor={`${idPrefix}-limits-mode`} className="text-xs text-muted-foreground">{t('Stop seeding when')}</Label>
          <select
            id={`${idPrefix}-limits-mode`}
            value={form.limitsMode}
            onChange={(e) => onChange({ ...form, limitsMode: e.target.value })}
            className={cn(selectClass, roomy && field)}
          >
            <option value="Default">{t('qBittorrent\'s default')}</option>
            <option value="MatchAny">{t('Any one limit is reached')}</option>
            <option value="MatchAll">{t('Every set limit is reached')}</option>
          </select>
        </div>
      )}

      {warning && <p role="alert" className="text-xs text-destructive">{warning}</p>}
    </>
  )
}

// The choices for seeding limits, for a drop-down. The default is the category's limits, if it has
// any, and else the global ones.
export function ShareModeOptions() {
  return (
    <>
      <option value="global">{t('qBittorrent\'s default')}</option>
      <option value="none">{t('No limit')}</option>
      <option value="custom">{t('Custom limits')}</option>
    </>
  )
}
