import { CircleArrowDown, CircleArrowRight, CircleArrowUp, CircleCheck, CircleEllipsis, CircleExclamationPoint, CirclePause, CirclePlay, CircleQuestionMark, CircleX, Clock, type LucideIcon } from 'lucide-react'
import { CircleActivity, CircleDashedDown, CircleDashedUp, CircleFlat, CircleHardDrive, CircleHourglass, CircleRotate, CircleTriangle } from './circledIcons'
import { isStoppedComplete, isStoppedState } from './torrentState'
import type { StatusFilter } from './torrentFilters'

// The icons of the sidebar's statuses, which the table's status icons reuse, each inside a circle.
// Active and inactive are the same line, with and without a pulse; stalled is an
// hourglass, and the arrow of its direction in a dashed circle when it's only one of the two; trackers
// have a cross (error), three dots (other error) and a triangle (warning). Simple
// shapes only: a folder or a server is a blur at this size.
export const STATUS_ICONS: Record<StatusFilter, LucideIcon> = {
  downloading: CircleArrowDown, seeding: CircleArrowUp, completed: CircleCheck, running: CirclePlay, stopped: CirclePause, active: CircleActivity, inactive: CircleFlat,
  stalled: CircleHourglass, stalledUploading: CircleDashedUp, stalledDownloading: CircleDashedDown, checking: CircleRotate, moving: CircleArrowRight,
  errored: CircleExclamationPoint, trackerError: CircleX, otherError: CircleEllipsis, trackerWarning: CircleTriangle,
}

// The icon for a torrent's own state, as in the table's status icon column.
export function getStateIcon(state: string): LucideIcon {
  if (isStoppedState(state)) return isStoppedComplete(state) ? STATUS_ICONS.completed : STATUS_ICONS.stopped
  switch (state) {
    case 'downloading': case 'forcedDL': case 'metaDL': case 'forcedMetaDL': return STATUS_ICONS.downloading
    case 'uploading': case 'forcedUP': return STATUS_ICONS.seeding
    case 'stalledDL': return STATUS_ICONS.stalledDownloading
    case 'stalledUP': return STATUS_ICONS.stalledUploading
    case 'queuedDL': case 'queuedUP': return Clock
    case 'checkingDL': case 'checkingUP': case 'checkingResumeData': return STATUS_ICONS.checking
    case 'moving': return STATUS_ICONS.moving
    case 'error': case 'missingFiles': case 'unknown': return STATUS_ICONS.errored
    case 'allocating': return CircleHardDrive
    default: return CircleQuestionMark
  }
}
