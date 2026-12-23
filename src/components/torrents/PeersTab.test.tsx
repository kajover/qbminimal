// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, expect, it, vi } from 'vitest'
import { setIncognito } from '@/lib/incognito'

vi.mock('@/lib/api', () => ({ qbitClient: {
  getTorrentPeers: async () => ({ rid: 1, showFlags: true, peers: { '203.0.113.5:6881': { ip: '203.0.113.5', port: 6881, client: 'x', progress: 0.9999, files: 'Secret name.mkv' } } }),
} }))
import { PeersTab } from './PeersTab'

afterEach(() => setIncognito(false))

it.each([[false, 1], [true, 0]])('names a peer\'s files unless incognito mode is on (%s)', async (on, shown) => {
  setIncognito(on)
  render(<QueryClientProvider client={new QueryClient()}><PeersTab hash="h" /></QueryClientProvider>)
  // One peer, drawn once.
  fireEvent.click(await screen.findByRole('button', { name: 'Show more' }))
  expect(screen.queryAllByText('Secret name.mkv')).toHaveLength(shown)
})

it('shows 100% only for a peer that has everything', async () => {
  render(<QueryClientProvider client={new QueryClient()}><PeersTab hash="h" /></QueryClientProvider>)
  expect(await screen.findByText(/99\.9%/)).toBeInTheDocument()
  expect(screen.queryByText(/100%/)).not.toBeInTheDocument()
})
