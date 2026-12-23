import { Fragment, type ReactNode } from 'react'
import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CopyButton } from '@/components/CopyButton'
import { getTorrentExportUrl } from '@/lib/api'
import { formatBytes, formatDateTime, formatDuration, formatRatio, wholePercent } from '@/lib/format'
import { DOWN_SPEED_COLOR, formatEta, getStateLabel, getStatePill, UP_SPEED_COLOR } from '@/lib/torrentState'
import { cn } from '@/lib/utils'
import type { Torrent } from '@/types'
import { ratioLimitShown } from '@/lib/torrentColumns'
import { DetailsHeading } from './DetailsHeading'
import { PieceBar } from './PieceBar'
import { SpeedChart } from './SpeedChart'
import { t } from '@/i18n'

// How the torrent is doing comes first, then its figures in compact columns, its speed and pieces, and
// last its identifiers, each with a copy button. Values a qBittorrent version doesn't send are left out.

type Value = ReactNode | undefined | false
const shown = (value: Value) => value !== undefined && value !== false && value !== '' && value !== null

// An identifier or path: its name above, the value in a fixed-width font, and a copy button.
// `full` spans both columns, for a long value such as the magnet link. `empty` is shown, without a copy button, when there's no value. `extra` follows
// the copy button, such as Export .torrent beside the magnet link; on phones it goes below, so the
// value keeps the row.
// Names often run without spaces: let them break after dots and underscores, not mid-word.
function breakable(text: string) {
  return text.split(/(?<=[._])/).map((part, i) => <Fragment key={i}>{i > 0 && <wbr />}{part}</Fragment>)
}

function Identity({ label, value, full, empty, extra }: { label: string; value: string | undefined; full?: boolean; empty?: string; extra?: ReactNode }) {
  if (!value && !empty) return null
  return (
    <div className={cn('min-w-0', full && 'sm:col-span-2')}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="flex min-h-6 min-w-0 items-center gap-1">
        {value ? (
          <>
            <span className="min-w-0 truncate font-mono text-xs" dir="ltr" title={value}>{value}</span>
            <CopyButton text={value} label={label} className="size-6" iconClassName="size-3" />
            {extra && <span className="shrink-0 max-sm:hidden">{extra}</span>}
          </>
        ) : <span className="text-xs text-muted-foreground">{empty}</span>}
      </dd>
      {value && extra && <dd className="-ms-2 sm:hidden">{extra}</dd>}
    </div>
  )
}

// One figure in a column: the name on the left, the value on the right.
function Stat({ label, value, className, mark }: { label: string; value: Value; className?: string; mark?: Record<`data-${string}`, string> }) {
  if (!shown(value)) return null
  return (
    <div {...mark} className="flex items-baseline justify-between gap-3 py-0.5 text-xs">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className={cn('truncate text-end font-medium tabular-nums', className)} title={typeof value === 'string' ? value : undefined}>{value}</dd>
    </div>
  )
}

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0">
      <DetailsHeading>{title}</DetailsHeading>
      <dl>{children}</dl>
    </section>
  )
}

const limit = (bytes: number | undefined) => (bytes && bytes > 0 ? `${formatBytes(bytes)}/s` : '∞')
// qBittorrent's -2 means the global setting, -1 no limit.
const shareLimit = (value: number | undefined, format: (n: number) => string) =>
  value === undefined ? undefined : value === -2 ? t('Global') : value < 0 ? '∞' : format(value)

// The same limit as the table's Ratio limit column, saying where it comes from when that's the
// global setting.
const ratioLimitText = (torrent: Torrent) => {
  const shown = ratioLimitShown(torrent)
  return shown && (shown.inherited && shown.text !== t('Global') ? `${shown.text} (${t('Global')})` : shown.text)
}

// How the torrent is doing, at a glance: its status, how far it is, how long it still takes and how
// fast it goes. A finished torrent has its ratio in place of the time left.
function Summary({ torrent: x }: { torrent: Torrent }) {
  const eta = formatEta(x.eta)
  const percent = wholePercent(x.progress)
  return (
    <section className="space-y-2">
      {/* The name wraps, so it's always whole, with the copy button beside its first line. */}
      <div className="flex min-w-0 items-start gap-1">
        <p className="min-w-0 py-0.5 text-sm font-medium wrap-anywhere" dir="auto">{breakable(x.name)}</p>
        <CopyButton text={x.name} label={t('Name')} className="size-6" iconClassName="size-3" />
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm tabular-nums">
        <span data-pill className={getStatePill(x.state, x.completion_on)}>{getStateLabel(x.state, x.completion_on)}</span>
        <span>{t('{part} of {whole}', { part: `${percent}%`, whole: formatBytes(x.size) })}</span>
        {x.progress < 1 ? eta !== '∞' && <span>{t('{time} left', { time: eta })}</span> : <span>{t('Ratio')} {formatRatio(x.ratio)}</span>}
        <span className={x.dlspeed > 0 ? DOWN_SPEED_COLOR : 'text-muted-foreground'} title={t('Down speed')}><span className="sr-only">{t('Down speed')} </span><span aria-hidden>↓ </span>{formatBytes(x.dlspeed)}/s</span>
        <span className={x.upspeed > 0 ? UP_SPEED_COLOR : 'text-muted-foreground'} title={t('Up speed')}><span className="sr-only">{t('Up speed')} </span><span aria-hidden>↑ </span>{formatBytes(x.upspeed)}/s</span>
        <span>{t('Seeds')} {x.num_seeds}</span>
      </div>
      <div role="progressbar" aria-label={t('Progress')} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="h-1.5 overflow-hidden rounded-full bg-primary/10">
        <div className="h-full rounded-full bg-primary" style={{ width: `${x.progress * 100}%` }} />
      </div>
      {/* Web API 2.17.0 and newer say why a torrent stopped with an error. */}
      {x.error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{x.error}</p>}
    </section>
  )
}

export function TorrentInfoTab({ torrent: x }: { torrent: Torrent }) {
  const has = (n: number | undefined) => n !== undefined && n >= 0
  const pair = (a: number, b: number) => `${Math.max(a, 0)} / ${Math.max(b, 0)}`
  const exportButton = x.has_metadata === false ? (
    <span className="inline-flex cursor-not-allowed" title={t('Available once qBittorrent has this torrent\'s metadata')}>
      <Button size="sm" variant="ghost" className="h-6 shrink-0 px-2 text-xs" disabled><Download className="size-3" />{t('Export .torrent')}</Button>
    </span>
  ) : (
    <Button size="sm" variant="ghost" className="h-6 shrink-0 px-2 text-xs" asChild>
      <a href={getTorrentExportUrl(x.hash)} download={`${x.name}.torrent`}><Download className="size-3" />{t('Export .torrent')}</a>
    </Button>
  )

  return (
    <div className="space-y-4 px-2 pt-1 pb-3">
      <Summary torrent={x} />

      <div className="grid gap-x-6 gap-y-4 border-t pt-3 sm:grid-cols-2 xl:grid-cols-4">
        <Column title={t('Transfer')}>
          {/* The phone sheet, dragged down, closes once its top passes this row (TorrentDetails). */}
          <Stat label={t('Downloaded')} value={formatBytes(x.downloaded ?? x.total_downloaded ?? 0)} mark={{ 'data-details-close': '' }} />
          <Stat label={t('Uploaded')} value={formatBytes(x.uploaded)} />
          <Stat label={t('Ratio')} value={formatRatio(x.ratio)} />
          <Stat label={t('Wasted')} value={has(x.total_wasted) && formatBytes(x.total_wasted!)} />
          <Stat label={t('Queue position')} value={x.priority > 0 ? x.priority : t('Not queued')} />
        </Column>
        <Column title={t('Network')}>
          <Stat label={t('Seeds')} value={pair(x.num_seeds, x.num_complete)} />
          <Stat label={t('Peers')} value={pair(x.num_leechs, x.num_incomplete)} />
          <Stat label={t('Connections')} value={has(x.connections_count) && (x.connections_limit && x.connections_limit > 0 ? pair(x.connections_count!, x.connections_limit) : String(x.connections_count))} />
          <Stat label={t('Availability')} value={has(x.availability) && x.availability!.toFixed(3)} />
          <Stat label={t('Pieces')} value={!!x.pieces_num && (x.piece_size ? `${pair(x.pieces_have ?? 0, x.pieces_num)} × ${formatBytes(x.piece_size)}` : pair(x.pieces_have ?? 0, x.pieces_num))} />
          {/* The details first open down to here on phones, and to below the columns elsewhere (detailsReach). */}
          <div aria-hidden data-details-reach className="h-px sm:hidden" />
        </Column>
        <Column title={t('Time')}>
          <Stat label={t('Added')} value={formatDateTime(x.added_on)} />
          <Stat label={t('Completed on')} value={x.completion_on > 0 && formatDateTime(x.completion_on)} />
          <Stat label={t('Created on')} value={!!x.creation_date && x.creation_date > 0 && formatDateTime(x.creation_date)} />
          {/* The phone sheet, dragged up, grows until this row shows; further, it maximizes. */}
          <Stat label={t('Active for')} value={formatDuration(x.time_active)} mark={{ 'data-details-grow': '' }} />
          <Stat label={t('Seeding for')} value={x.seeding_time > 0 && formatDuration(x.seeding_time)} />
          <Stat label={t('Next announce')} value={has(x.reannounce) && formatDuration(x.reannounce)} />
        </Column>
        <Column title={t('Limits')}>
          <Stat label={t('Down limit')} value={limit(x.dl_limit)} />
          <Stat label={t('Up limit')} value={limit(x.up_limit)} />
          <Stat label={t('Ratio limit')} value={ratioLimitText(x)} />
          <Stat label={t('Seeding time limit')} value={shareLimit(x.seeding_time_limit, n => formatDuration(n * 60))} />
          <Stat label={t('Category')} value={x.category || '-'} />
          <Stat label={t('Tags')} value={x.tags || '-'} />
          <Stat label={t('Private')} value={x.private != null && (x.private ? t('Yes') : t('No'))} />
          <Stat label={t('Created by')} value={x.created_by} />
        </Column>
      </div>
      <div aria-hidden data-details-reach className="-mt-4 h-px max-sm:hidden" />

      <section className="border-t pt-3">
        <DetailsHeading>{t('Speed')}</DetailsHeading>
        <SpeedChart hash={x.hash} />
      </section>

      <section className="border-t pt-3">
        <DetailsHeading>{t('Pieces')}</DetailsHeading>
        <div className="-mx-2">
          <PieceBar hash={x.hash} torrentComplete={x.progress >= 1} />
        </div>
      </section>

      {/* The identifiers and paths, looked up now and then, come last. */}
      <section className="border-t pt-3">
        <DetailsHeading>{t('About')}</DetailsHeading>
        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
          <Identity label={t('Hash')} value={x.hash} />
          <Identity label={t('Hash (v2)')} value={x.infohash_v2} />
          <Identity label={t('Save path')} value={x.save_path} />
          {/* The torrent's own folder, or its file when it has one. */}
          <Identity label={t('Content path')} value={x.content_path} />
          {/* qBittorrent's temporary path; without one, incomplete files are in the save path, shown again. */}
          <Identity label={t('Incomplete files')} value={x.download_path || x.save_path} />
          <Identity label={t('Magnet link')} value={x.magnet_uri} full extra={exportButton} />
          <Identity label={t('Comment')} value={x.comment} />
        </dl>
      </section>
    </div>
  )
}
