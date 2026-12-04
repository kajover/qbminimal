import type { TorrentPeer, TorrentPeers } from '@/types'

// What sync/torrentPeers sends: after the first answer, only the peers that changed (and only
// their changed fields) and the ones that left, counted from the `rid` sent back.
export interface PeersUpdate {
  rid?: number
  full_update?: boolean
  peers?: Record<string, Partial<TorrentPeer>>
  peers_removed?: string[]
  show_flags?: boolean
}

// The peer list after an update, from the list before it (none on the first fetch).
export function applyPeersUpdate(previous: TorrentPeers | undefined, update: PeersUpdate | null | undefined): TorrentPeers {
  const full = !previous || update?.full_update
  const peers: Record<string, TorrentPeer> = full ? {} : { ...previous.peers }
  for (const [key, changes] of Object.entries(update?.peers ?? {})) peers[key] = { ...peers[key], ...changes } as TorrentPeer
  for (const key of update?.peers_removed ?? []) delete peers[key]
  return {
    peers,
    showFlags: update?.show_flags ?? (full ? true : previous.showFlags),
    rid: update?.rid ?? 0,
  }
}
