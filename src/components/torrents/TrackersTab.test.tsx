// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { expect, it, vi } from 'vitest'

vi.mock('@/lib/api', async (original) => ({ ...await original<typeof import('@/lib/api')>(), qbitClient: {
  getTorrentTrackers: async () => [{ url: 'http://a.test/announce', status: 2, tier: 0, msg: '', num_seeds: 1, num_leeches: 1, num_peers: 1, num_downloaded: 1 }],
  getTorrentWebSeeds: async () => [],
} }))
import { TrackersTab } from './TrackersTab'

it('keeps a tracker\'s new address in both layouts, so turning the phone keeps it', async () => {
  render(<QueryClientProvider client={new QueryClient()}><TrackersTab hash="h" /></QueryClientProvider>)
  // One copy as a card and one in the table; which shows depends on the width.
  fireEvent.click((await screen.findAllByRole('button', { name: /^Edit http/ }))[0])
  fireEvent.change(screen.getAllByLabelText('Tracker URL')[0], { target: { value: 'http://b.test/announce' } })
  expect(screen.getAllByLabelText('Tracker URL').map(field => (field as HTMLInputElement).value)).toEqual(['http://b.test/announce', 'http://b.test/announce'])
  fireEvent.click(screen.getAllByRole('button', { name: 'Cancel' })[1])
  expect(screen.queryByLabelText('Tracker URL')).toBeNull()
})
