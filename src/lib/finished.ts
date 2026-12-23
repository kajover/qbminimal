import type { Torrent } from '@/types'

const isChecking = (torrent: Torrent) => torrent.state.startsWith('checking')

// Finds the torrents that finished downloading between two refreshes of the list. It remembers which
// ones were unfinished before a check: with "Recheck torrents on completion" on, qBittorrent checks a
// torrent as soon as it's downloaded, and only then is it finished. A finished torrent that's checked
// again, or one added with its files already there, didn't just finish. Nor did one whose files were
// missing (qBittorrent then says 0%) and are back.
export function finishFinder() {
  let unfinished = new Set<string>()
  return (before: Record<string, Torrent> | undefined, after: Record<string, Torrent>): Torrent[] => {
    const still = new Set<string>()
    const finished: Torrent[] = []
    for (const [hash, torrent] of Object.entries(after)) {
      const previous = before?.[hash]
      const waited = !!previous && (unfinished.has(hash) || (previous.progress < 1 && !isChecking(previous) && previous.state !== 'missingFiles'))
      if (torrent.state === 'missingFiles') continue
      if (torrent.progress < 1 && !isChecking(torrent)) still.add(hash)
      else if (waited && isChecking(torrent)) still.add(hash)
      // Nothing downloaded means its files were there all along.
      else if (waited && torrent.downloaded !== 0) finished.push(torrent)
    }
    unfinished = still
    return finished
  }
}
