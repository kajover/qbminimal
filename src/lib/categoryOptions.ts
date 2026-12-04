import type { TorrentCategory } from '@/types'
import { getShareLimitForm, type ShareLimitForm, type ShareLimits } from './shareLimits'

// Where a category's incomplete torrents are kept: as qBittorrent's global setting says, in a
// folder of their own, or in the save path with the finished ones.
export type IncompleteFolder = 'global' | 'own' | 'savePath'

// A category's settings besides its name and save path.
export interface CategoryExtras {
  incomplete: IncompleteFolder
  downloadPath: string
  // Only sent to Web API 2.16.2 and newer; older versions have no limits per category.
  limits?: ShareLimits
}

export function incompleteFolder(category: TorrentCategory | undefined): Pick<CategoryExtras, 'incomplete' | 'downloadPath'> {
  const value = category?.download_path ?? category?.downloadPath
  if (typeof value === 'string') return { incomplete: 'own', downloadPath: value }
  return { incomplete: value === false ? 'savePath' : 'global', downloadPath: '' }
}

// A category's limits in the form torrents use. A missing limit is the global one, as in qBittorrent.
export const categoryLimitForm = (category: TorrentCategory | undefined): ShareLimitForm => getShareLimitForm({
  ratio_limit: category?.ratio_limit ?? -2,
  seeding_time_limit: category?.seeding_time_limit ?? -2,
  inactive_seeding_time_limit: category?.inactive_seeding_time_limit ?? -2,
  share_limit_action: category?.share_limit_action ?? 'Default',
  share_limits_mode: category?.share_limits_mode ?? 'Default',
})

// For torrents/createCategory and editCategory. An empty downloadPathEnabled means the global setting.
export function categoryParams({ incomplete, downloadPath, limits }: CategoryExtras): Record<string, string | number | undefined> {
  return {
    downloadPathEnabled: incomplete === 'global' ? '' : String(incomplete === 'own'),
    downloadPath: incomplete === 'own' ? downloadPath.trim() : undefined,
    ...(limits && {
      ratioLimit: limits.ratioLimit,
      seedingTimeLimit: limits.seedingTimeLimit,
      inactiveSeedingTimeLimit: limits.inactiveSeedingTimeLimit,
      shareLimitAction: limits.shareLimitAction,
      shareLimitsMode: limits.shareLimitsMode ?? 'Default',
    }),
  }
}
