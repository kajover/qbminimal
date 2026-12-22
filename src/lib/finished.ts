import type { Torrent } from '@/types'

// Torrents that finished downloading between two refreshes of the list. A recheck counts up from 0
// too, and a torrent found whole by it didn't just finish.
export function findFinished(before: Record<string, Torrent> | undefined, after: Record<string, Torrent>): Torrent[] {
  if (!before) return []
  return Object.entries(after).flatMap(([hash, torrent]) => {
    const previous = before[hash]
    return previous && previous.progress < 1 && !previous.state.startsWith('checking') && torrent.progress >= 1 ? [torrent] : []
  })
}
