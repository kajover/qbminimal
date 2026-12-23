// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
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

it('leaves the box of another file open when a rename is answered late', async () => {
  const file = (index: number, name: string) => ({ index, name, size: 1, progress: 1, priority: 1, is_seed: true, piece_range: [0, 0], availability: 1 }) as unknown as TorrentFile
  vi.spyOn(qbitClient, 'getTorrentFiles').mockResolvedValue([file(0, 'one.mkv'), file(1, 'two.mkv')])
  let answer = () => {}
  const renameFile = vi.spyOn(qbitClient, 'renameFile').mockImplementation(() => new Promise<void>(resolve => { answer = resolve }))
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><TorrentContentTab hash="h" /></QueryClientProvider>)
  fireEvent.click(await screen.findByRole('button', { name: 'Rename one.mkv' }))
  fireEvent.change(screen.getByDisplayValue('one.mkv'), { target: { value: 'uno.mkv' } })
  fireEvent.submit(screen.getByDisplayValue('uno.mkv').closest('form')!)
  await waitFor(() => expect(renameFile).toHaveBeenCalled())
  fireEvent.click(screen.getByRole('button', { name: 'Rename two.mkv' }))
  fireEvent.change(screen.getByDisplayValue('two.mkv'), { target: { value: 'dos.mkv' } })
  await act(async () => { answer(); await new Promise(resolve => setTimeout(resolve, 20)) })
  expect(screen.getByDisplayValue('dos.mkv')).toBeInTheDocument()
})

it('offers Collapse all while every folder is open, also after a closed one was renamed', async () => {
  const file = (index: number, name: string) => ({ index, name, size: 1, progress: 1, priority: 1, is_seed: true, piece_range: [0, 0], availability: 1 }) as unknown as TorrentFile
  const files = vi.spyOn(qbitClient, 'getTorrentFiles').mockResolvedValue([file(0, 'Show/one.mkv')])
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  // As wide as a desktop panel: phones open the rows' details too.
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(2000)
  render(<QueryClientProvider client={client}><TorrentContentTab hash="h" /></QueryClientProvider>)
  fireEvent.click(await screen.findByRole('button', { name: 'Collapse Show' }))
  files.mockResolvedValue([file(0, 'Series/one.mkv')])
  await act(() => client.invalidateQueries())
  expect(await screen.findByText('one.mkv')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Collapse all' }))
  expect(screen.queryByText('one.mkv')).toBeNull()
})
