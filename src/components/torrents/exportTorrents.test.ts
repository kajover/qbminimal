// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import type { Torrent } from '@/types'
import { exportTorrents, useBulkActions } from './bulkActions'

const mocks = vi.hoisted(() => ({ exportTorrent: vi.fn(), saveFile: vi.fn(), error: vi.fn() }))
vi.mock('@/lib/api', async (original) => {
  const api = await original<typeof import('@/lib/api')>()
  return { ...api, qbitClient: Object.assign(Object.create(api.qbitClient), { exportTorrent: mocks.exportTorrent }) }
})
vi.mock('@/lib/fileDownloads', async (original) => ({ ...await original<object>(), saveFile: mocks.saveFile }))
vi.mock('sonner', () => ({ toast: { error: mocks.error } }))

afterEach(() => vi.clearAllMocks())

const torrents = (count: number) => Array.from({ length: count }, (_, i) => ({ hash: `h${i}`, name: `t${i}` }) as Torrent)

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

it('saves several as one .zip, as browsers drop some of many downloads at once', async () => {
  const clicked = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockReset().mockImplementation(() => undefined)
  mocks.exportTorrent.mockImplementation((hash: string) => (hash === 'h7' ? Promise.reject(new Error('gone')) : Promise.resolve({ arrayBuffer: async () => new TextEncoder().encode(`d${hash}`).buffer })))
  exportTorrents(torrents(13))
  await vi.waitFor(() => expect(mocks.error).toHaveBeenCalled())
  expect(clicked).not.toHaveBeenCalled()
  expect(mocks.saveFile).toHaveBeenCalledTimes(1)
  expect(mocks.saveFile.mock.lastCall?.[1]).toBe('torrents.zip')
  // One that couldn't be loaded is named, and the others are saved all the same.
  expect(mocks.exportTorrent).toHaveBeenCalledTimes(13)
  expect(mocks.error.mock.lastCall?.[1]).toEqual({ description: 't7.torrent' })
  // A single one needs no .zip.
  exportTorrents(torrents(1))
  expect(clicked).toHaveBeenCalledTimes(1)
})

it('leaves out what is no .torrent file, and names only the first few missing', async () => {
  mocks.exportTorrent.mockImplementation(async (hash: string) => new Blob([hash === 'h0' ? 'd4:infodee' : '<html>Sign in</html>']))
  exportTorrents(torrents(9))
  await vi.waitFor(() => expect(mocks.error).toHaveBeenCalled())
  expect(mocks.saveFile).toHaveBeenCalledTimes(1)
  expect(mocks.error.mock.lastCall?.[1]).toEqual({ description: 't1.torrent, t2.torrent, t3.torrent, t4.torrent, t5.torrent, …' })
})
