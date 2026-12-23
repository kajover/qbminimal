import { Clock } from 'lucide-react'
import { formatDuration } from '@/lib/format'
import { scheduleOf, seedingLeft } from '@/lib/scheduledDelete'
import type { Torrent } from '@/types'
import { t } from '@/i18n'

type Marked = Pick<Torrent, 'ratio_limit' | 'seeding_time_limit' | 'inactive_seeding_time_limit' | 'share_limit_action' | 'share_limits_mode' | 'seeding_time'>

// "7d", not "7d 0h": the terms are round numbers.
const roundDuration = (seconds: number) => formatDuration(seconds).replace(/ 0[a-z]$/, '')

// What the clock says on hover: the terms, the files, and the seeding time left.
function scheduleSummary(torrent: Marked): string | null {
  const schedule = scheduleOf(torrent)
  if (!schedule) return null
  const time = schedule.seedingMinutes === null ? null : roundDuration(schedule.seedingMinutes * 60)
  const ratio = schedule.ratio
  // qBittorrent can also be told to wait for every limit.
  const all = torrent.share_limits_mode === 'MatchAll'
  const terms = time !== null && ratio !== null
    ? all ? t('Deleted after {time} of seeding and at ratio {ratio}.', { time, ratio }) : t('Deleted after {time} of seeding or at ratio {ratio}.', { time, ratio })
    : time !== null ? t('Deleted after {time} of seeding.', { time }) : t('Deleted at ratio {ratio}.', { ratio })
  // Set in Seeding limits rather than by Delete later, and deletes it just the same.
  const inactive = torrent.inactive_seeding_time_limit
  const left = seedingLeft(torrent, schedule)
  return [
    terms,
    inactive >= 0 ? `${t('Inactive time')}: ${roundDuration(inactive * 60)}.` : null,
    schedule.withFiles ? t('Its files are deleted too.') : t('Its files stay on disk.'),
    left !== null && left > 0 && torrent.seeding_time > 0 ? t('Seeding left: {time}', { time: formatDuration(left) }) : null,
  ].filter(Boolean).join(' ')
}

// A clock before the name of a torrent that qBittorrent will delete later.
export function ScheduledDeleteMark({ torrent }: { torrent: Marked }) {
  const summary = scheduleSummary(torrent)
  if (!summary) return null
  // In a <bdi>, as its text would otherwise decide which direction the name beside it is in.
  return (
    <span className="me-1">
      <bdi><Clock role="img" aria-label={summary} className="inline size-3.5 align-[-0.125em] text-amber-700 dark:text-amber-400"><title>{summary}</title></Clock></bdi>
    </span>
  )
}
