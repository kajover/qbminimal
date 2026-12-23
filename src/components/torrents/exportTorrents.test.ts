// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import type { Torrent } from '@/types'
import { exportTorrents, useBulkActions } from './bulkActions'

afterEach(() => vi.useRealTimers())

const torrents = (count: number) => Array.from({ length: count }, (_, i) => ({ hash: `h${i}`, name: `t${i}` }) as Torrent)

it('saves every torrent, never more than the ten a second Chrome allows', () => {
  vi.useFakeTimers()
  const at: number[] = []
  const names: string[] = []
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    at.push(Date.now())
    names.push(this.download)
  })
  exportTorrents(torrents(25))
  expect(names).toEqual(['t0.torrent'])
  vi.runAllTimers()
  expect(names).toEqual(torrents(25).map(torrent => `${torrent.name}.torrent`))
  for (const start of at) expect(at.filter(time => time >= start && time <= start + 1000).length).toBeLessThanOrEqual(10)
})

it('leaves out torrents qBittorrent has no .torrent for yet', () => {
  const entry = (list: Torrent[]) => {
    const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: new QueryClient() }, children)
    return renderHook(() => useBulkActions(list, () => undefined), { wrapper }).result.current.flatMap(group => group.entries).find(({ id }) => id === 'export')!
  }
  const clicked = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockReset().mockImplementation(() => undefined)
  const [magnet, ready] = [{ ...torrents(1)[0], has_metadata: false }, torrents(2)[1]]
  expect(entry([magnet]).disabled).toBe(true)
  entry([magnet, ready]).onSelect()
  expect(clicked).toHaveBeenCalledTimes(1)
  expect((clicked.mock.contexts[0] as HTMLAnchorElement).download).toBe('t1.torrent')
})
