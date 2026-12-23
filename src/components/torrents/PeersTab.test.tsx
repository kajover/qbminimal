// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, expect, it, vi } from 'vitest'
import { setIncognito } from '@/lib/incognito'

vi.mock('@/lib/api', () => ({ qbitClient: {
  getTorrentPeers: async () => ({ rid: 1, showFlags: true, peers: { '203.0.113.5:6881': { ip: '203.0.113.5', port: 6881, client: 'x', progress: 0.9999, files: 'Secret name.mkv' }, 'abc.b32.i2p': { client: 'i2p-client', progress: 0.5 } } }),
} }))
import { PeersTab } from './PeersTab'

afterEach(() => setIncognito(false))

it.each([[false, 1], [true, 0]])('names a peer\'s files unless incognito mode is on (%s)', async (on, shown) => {
  setIncognito(on)
  render(<QueryClientProvider client={new QueryClient()}><PeersTab hash="h" /></QueryClientProvider>)
  // One of the two peers has files.
  for (const more of await screen.findAllByRole('button', { name: 'Show more' })) fireEvent.click(more)
  expect(screen.queryAllByText('Secret name.mkv')).toHaveLength(shown)
})

it('shows 100% only for a peer that has everything', async () => {
  render(<QueryClientProvider client={new QueryClient()}><PeersTab hash="h" /></QueryClientProvider>)
  expect(await screen.findByText(/99\.9%/)).toBeInTheDocument()
  expect(screen.queryByText(/100%/)).not.toBeInTheDocument()
})

it('offers to ban only peers with an IP address, as qBittorrent bans no others', async () => {
  render(<QueryClientProvider client={new QueryClient()}><PeersTab hash="h" /></QueryClientProvider>)
  await screen.findByText(/i2p-client/)
  expect(screen.getAllByRole('button', { name: /^Ban / }).map(button => button.getAttribute('aria-label'))).toEqual(['Ban 203.0.113.5'])
})

it('says which column the peers are sorted by', async () => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} }))
  render(<QueryClientProvider client={new QueryClient()}><PeersTab hash="h" /></QueryClientProvider>)
  const title = await screen.findByRole('button', { name: 'Client' })
  expect(title.closest('th')).not.toHaveAttribute('aria-sort')
  fireEvent.click(title)
  expect(title.closest('th')).toHaveAttribute('aria-sort', 'ascending')
  fireEvent.click(title)
  expect(title.closest('th')).toHaveAttribute('aria-sort', 'descending')
  vi.unstubAllGlobals()
})
