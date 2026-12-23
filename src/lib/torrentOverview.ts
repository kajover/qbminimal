import type { Torrent } from '@/types'
import { countFilterOptions, groupTrackersByHost } from './torrentFilters'

// Figures across every torrent for Statistics, worked out from the torrent list already loaded.
export interface TorrentOverview {
  total: number
  // Bytes, summed here as qBittorrent doesn't report it.
  size: number
  downloading: number
  seeding: number
  stopped: number
  stalled: number
  errored: number
  private: number
  // Bytes still to download, of the unfinished torrents.
  remaining: number
  // Seconds until that's done at the given speed, or null when nothing is downloading.
  eta: number | null
  downloaded: number
  uploaded: number
  // Uploaded over downloaded: Infinity with nothing downloaded, null with nothing uploaded either.
  ratio: number | null
  trackers: number
}


export function torrentOverview(torrents: Torrent[], downloadSpeed: number, trackerMap: Record<string, string[]>): TorrentOverview {
  const status = countFilterOptions(torrents, new Map()).status
  const remaining = torrents.reduce((sum, torrent) => sum + (torrent.progress < 1 ? Math.max(torrent.amount_left ?? 0, 0) : 0), 0)
  const downloaded = torrents.reduce((sum, torrent) => sum + Math.max(torrent.downloaded ?? torrent.total_downloaded ?? 0, 0), 0)
  const uploaded = torrents.reduce((sum, torrent) => sum + Math.max(torrent.uploaded ?? 0, 0), 0)
  return {
    total: torrents.length,
    size: torrents.reduce((sum, torrent) => sum + Math.max(torrent.size ?? 0, 0), 0),
    downloading: status.downloading,
    seeding: status.seeding,
    stopped: status.stopped,
    stalled: status.stalled,
    errored: status.errored,
    private: torrents.filter(torrent => torrent.private).length,
    remaining,
    eta: remaining > 0 && downloadSpeed > 0 ? Math.round(remaining / downloadSpeed) : null,
    downloaded,
    uploaded,
    ratio: downloaded > 0 || uploaded > 0 ? uploaded / downloaded : null,
    // As the filters list them: a torrent itself only names the tracker that works.
    trackers: groupTrackersByHost(trackerMap).size,
  }
}
