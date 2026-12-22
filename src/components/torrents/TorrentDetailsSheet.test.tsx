// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import type { Torrent } from '@/types'
import { TorrentDetailsDialog } from './TorrentDetailsSheet'

const torrent = {
  hash: 'h', name: 'Ubuntu', state: 'uploading', progress: 1, size: 1, total_size: 1, category: '', tags: '', save_path: '/downloads',
  tracker: '', ratio: 1, eta: 0, priority: 0, dlspeed: 0, upspeed: 0, added_on: 1, completion_on: 1,
} as unknown as Torrent

it('stays open when only the focus leaves it, as after the More menu, and closes on a press outside', async () => {
  const onClose = vi.fn()
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } })
  render(<QueryClientProvider client={client}><button>More actions</button><TorrentDetailsDialog torrent={torrent} onClose={onClose} onDelete={() => {}} /></QueryClientProvider>)
  const outside = screen.getByRole('button', { name: 'More actions' })
  // Radix listens from the next tick on.
  await act(() => new Promise(resolve => setTimeout(resolve, 20)))
  act(() => screen.getByRole('button', { name: 'Close details' }).focus())
  act(() => outside.focus())
  await act(() => new Promise(resolve => setTimeout(resolve, 300)))
  expect(onClose).not.toHaveBeenCalled()
  fireEvent.pointerDown(outside)
  fireEvent.click(outside)
  await waitFor(() => expect(onClose).toHaveBeenCalled())
})
