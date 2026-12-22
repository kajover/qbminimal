// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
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

it('keeps a typed new name in sight when a second link is added, so it can be taken out', () => {
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } })
  render(<QueryClientProvider client={client}><AddTorrentDialog open onOpenChange={() => {}} /></QueryClientProvider>)
  if (!screen.queryByLabelText(/^Rename torrent/)) fireEvent.click(screen.getByText('More options'))
  const links = screen.getByRole('textbox', { name: /links/ })
  fireEvent.change(links, { target: { value: 'https://a.test/1.torrent' } })
  fireEvent.change(screen.getByLabelText(/^Rename torrent/), { target: { value: 'New' } })
  fireEvent.change(links, { target: { value: 'https://a.test/1.torrent\nhttps://a.test/2.torrent' } })
  expect(screen.getByLabelText(/^Rename torrent/)).toHaveValue('New')
  fireEvent.change(screen.getByLabelText(/^Rename torrent/), { target: { value: '' } })
  expect(screen.queryByLabelText(/^Rename torrent/)).toBeNull()
})
