import { useMemo } from 'react'
import { copyAndSay } from '@/components/CopyButton'
import { Copy, EyeOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CopyButton } from '@/components/CopyButton'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { t } from '@/i18n'
import type { LogField } from '@/lib/logDetails'
import { JsonView } from '@/components/JsonView'
import { formatLogTime } from '@/lib/logExport'
import { cn } from '@/lib/utils'

// One entry of either log, as the list shows it.
export interface LogRow {
  // Unique across both logs, whose ids overlap.
  key: string
  id: number
  timestamp: number
  // The word shown in the badge.
  label: string
  // The English word for an export, so it reads the same in every language.
  level: string
  badge: string
  message: string
  // The message split into its sentence and its details, as parseLogMessage reads it.
  summary: string
  fields: LogField[]
  // What "Hide similar entries" hides by: the sentence, which stays the same while the details
  // (a torrent's name, an address) change. Only the general log's entries have one.
  hideKey?: string
}

export function LogBadge({ row }: { row: LogRow }) {
  return <span className={cn('inline-flex items-center rounded-md px-1.5 py-0.5 text-xs font-medium', row.badge)}>{row.label}</span>
}



// The entry on its own: the sentence as the title, its details one per line to read and copy
// apart, and the whole entry as JSON, coloured, for pasting elsewhere.
export function LogEntryDialog({ row, onClose, onHide }: { row: LogRow; onClose: () => void; onHide: (key: string) => void }) {
  const json = useMemo(() => {
    const details = row.fields.length ? { details: Object.fromEntries(row.fields.map(field => [field.key, field.value])) } : {}
    return JSON.stringify({ id: row.id, time: formatLogTime(row.timestamp), level: row.level, message: row.message, ...details }, null, 2)
  }, [row])

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent aria-describedby={undefined} className="max-h-[85dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader className="pe-8 text-start">
          <div className="flex items-center gap-2">
            <LogBadge row={row} />
            <span className="text-xs tabular-nums text-muted-foreground">{formatLogTime(row.timestamp)}</span>
          </div>
          <DialogTitle className="px-0! break-words text-start leading-snug">{row.summary || row.message}</DialogTitle>
        </DialogHeader>

        {row.fields.length > 0 && (
          <dl className="min-w-0 divide-y rounded-md border text-sm">
            {/* On phones the name goes above its value, which would get no room beside it. */}
            {row.fields.map((field, index) => (
              <div key={index} className="items-center gap-x-3 py-1 ps-3 pe-1 max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] sm:flex max-sm:*:last:col-start-2 max-sm:*:last:row-span-2 max-sm:*:last:row-start-1">
                <dt className="text-muted-foreground sm:w-32 sm:shrink-0">{field.key}</dt>
                <dd className="min-w-0 flex-1 font-mono text-xs [overflow-wrap:anywhere]"><bdi>{field.value}</bdi></dd>
                <CopyButton text={field.value} label={field.key} />
              </div>
            ))}
          </dl>
        )}

        <JsonView json={json} />

        <DialogFooter className="flex-row flex-wrap gap-2 sm:justify-start">
          <Button variant="outline" onClick={() => void copyAndSay(json, 'JSON')}><Copy />{t('Copy JSON')}</Button>
          <Button variant="outline" onClick={() => void copyAndSay(row.message, t('Message'))}><Copy />{t('Copy message')}</Button>
          {row.hideKey && (
            <Button variant="outline" className="h-auto min-h-9 max-w-full whitespace-normal" onClick={() => { onHide(row.hideKey!); onClose() }}><EyeOff />{t('Hide similar entries')}</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
