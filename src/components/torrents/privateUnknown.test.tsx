// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { expect, it, vi } from 'vitest'
import type { Torrent } from '@/types'

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>()
  return { ...actual, qbitClient: new Proxy({}, { get: () => async () => [] }) }
})
const { TorrentInfoTab } = await import('./TorrentInfoTab')

const magnet = { hash: 'h', name: 'magnet', state: 'metaDL', progress: 0, size: 0, total_size: 0, ratio: 0, eta: 8640000, tags: '', category: '', tracker: '', save_path: '/data', magnet_uri: '', dlspeed: 0, upspeed: 0 } as unknown as Torrent
const show = (isPrivate: boolean | null) => {
  const { unmount } = render(<QueryClientProvider client={new QueryClient()}><TorrentInfoTab torrent={{ ...magnet, private: isPrivate }} /></QueryClientProvider>)
  const shown = screen.queryByText('Private')?.parentElement?.textContent
  unmount()
  return shown
}

it('says whether a torrent is private only once qBittorrent knows', () => {
  expect(show(null)).toBeUndefined()
  expect(show(false)).toBe('PrivateNo')
})
