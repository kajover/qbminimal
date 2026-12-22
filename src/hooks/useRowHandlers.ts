import { useLayoutEffect, useRef, useState } from 'react'
import type { RowProps } from '@/hooks/useRowPress'
import type { Torrent } from '@/types'

// The events a row or card hands on to the list's row handlers.
const EVENTS = ['onPointerDown', 'onPointerMove', 'onPointerUp', 'onPointerCancel', 'onClick', 'onContextMenu', 'onFocus', 'onKeyDown'] as const
export type RowHandlers = Pick<RowProps, typeof EVENTS[number]> & { onToggle: (range: boolean) => void }

// The torrents by hash, once per list: pointer moves look them up, and a find over
// 10,000 torrents on each would show.
const hashMaps = new WeakMap<readonly Torrent[], Map<string, Torrent>>()
function byHash(torrents: readonly Torrent[]): Map<string, Torrent> {
  let map = hashMaps.get(torrents)
  if (!map) {
    map = new Map(torrents.map(torrent => [torrent.hash, torrent]))
    hashMaps.set(torrents, map)
  }
  return map
}

// Handlers that stay the same for each torrent, so its row or card isn't drawn again for them. They
// pass each event on to the list's current handlers.
export function useRowHandlers(torrents: Torrent[], rowProps: (torrent: Torrent) => RowProps, onToggle: (hash: string, range: boolean) => void): (hash: string) => RowHandlers {
  const latest = useRef({ rowProps, onToggle, torrents })
  useLayoutEffect(() => { latest.current = { rowProps, onToggle, torrents } })
  // One set of handlers per torrent for as long as the list is shown.
  const [cache] = useState(() => new Map<string, RowHandlers>())
  return (hash) => {
    let handlers = cache.get(hash)
    if (!handlers) {
      const forward = (name: typeof EVENTS[number]) => (event: never) => {
        const torrent = byHash(latest.current.torrents).get(hash)
        const handler = torrent && latest.current.rowProps(torrent)[name] as ((event: never) => void) | undefined
        handler?.(event)
      }
      handlers = Object.fromEntries(EVENTS.map(name => [name, forward(name)])) as unknown as RowHandlers
      handlers.onToggle = (range) => latest.current.onToggle(hash, range)
      cache.set(hash, handlers)
    }
    return handlers
  }
}
