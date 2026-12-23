// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { expect, it, vi } from 'vitest'
import { qbitClient } from '@/lib/api'
import type { TorrentFile } from '@/types'
import { TorrentContentTab } from './TorrentContentTab'

it('closes and opens folders while searching too, and leaves the ones outside the search as they were', async () => {
  const file = (index: number, name: string) => ({ index, name, size: 1, progress: 1, priority: 1, is_seed: true, piece_range: [0, 0], availability: 1 }) as unknown as TorrentFile
  vi.spyOn(qbitClient, 'getTorrentFiles').mockResolvedValue([file(0, 'Show/one.mkv'), file(1, 'Show/two.mkv')])
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><TorrentContentTab hash="h" /></QueryClientProvider>)
  await screen.findByText('one.mkv')
  const search = screen.getByRole('searchbox', { name: 'Search' })
  fireEvent.change(search, { target: { value: 'one' } })
  expect(screen.queryByText('two.mkv')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Collapse Show' }))
  expect(screen.queryByText('one.mkv')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Expand all' }))
  expect(screen.getByText('one.mkv')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Collapse Show' }))
  fireEvent.change(search, { target: { value: '' } })
  expect(screen.getByText('two.mkv')).toBeInTheDocument()
})
