// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, expect, it, vi } from 'vitest'
import { AddTorrentDialog } from './AddTorrentView'

afterEach(() => vi.unstubAllGlobals())

it.each([
  ['iPhone', 'iPhone', 5, null],
  ['Macintosh', 'MacIntel', 5, null],
  ['Macintosh', 'MacIntel', 0, '.torrent,application/x-bittorrent'],
] as const)('sets the picker filter for %s (%s) with %i touch points', (userAgent, platform, maxTouchPoints, accept) => {
  vi.stubGlobal('navigator', { userAgent, platform, maxTouchPoints })
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } })
  render(<QueryClientProvider client={client}><AddTorrentDialog open onOpenChange={() => {}} /></QueryClientProvider>)
  expect(screen.getByLabelText('Torrent files').getAttribute('accept')).toBe(accept)
})
