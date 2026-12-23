// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { expect, it, vi } from 'vitest'
import type { Torrent } from '@/types'
import { TorrentDetailsPanel } from './TorrentDetails'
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

it('changes the size of the details by the keyboard too', () => {
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } })
  render(<QueryClientProvider client={client}><TorrentDetailsDialog torrent={torrent} onClose={() => {}} onDelete={() => {}} /></QueryClientProvider>)
  fireEvent.keyDown(screen.getByRole('button', { name: 'Make the details larger' }), { key: 'Enter' })
  fireEvent.keyDown(screen.getByRole('button', { name: 'Make the details smaller' }), { key: ' ' })
  expect(screen.getByRole('button', { name: 'Make the details larger' })).toBeInTheDocument()
})

it('gives the focus back to the row it was opened from, and the panel to the row it shows', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } })
  const page = (details: ReactNode) => <QueryClientProvider client={client}><button data-hash="h">Row</button>{details}</QueryClientProvider>
  const props = { torrent, onClose: () => {}, onDelete: () => {} }
  for (const details of [<TorrentDetailsDialog key="sheet" {...props} />, <TorrentDetailsPanel key="panel" {...props} />]) {
    const { rerender, unmount } = render(page(null))
    act(() => screen.getByRole('button', { name: 'Row' }).focus())
    rerender(page(details))
    act(() => screen.getByRole('button', { name: 'Close details' }).focus())
    rerender(page(null))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Row' })).toHaveFocus())
    unmount()
  }
})

it('goes back to its place when a second finger lands while it is pulled down', () => {
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } })
  render(<QueryClientProvider client={client}><TorrentDetailsDialog torrent={torrent} onClose={() => {}} onDelete={() => {}} /></QueryClientProvider>)
  const sheet = screen.getByRole('dialog')
  const inside = screen.getByRole('button', { name: 'Close details' })
  const finger = (clientY: number) => ({ clientX: 100, clientY })
  fireEvent.touchStart(inside, { touches: [finger(100)] })
  fireEvent.touchMove(inside, { touches: [finger(110)] })
  expect(document.documentElement.dataset.dragCursor).toBe('')
  fireEvent.touchStart(inside, { touches: [finger(110), finger(300)] })
  fireEvent.touchEnd(inside, { touches: [], changedTouches: [finger(110), finger(300)] })
  expect(document.documentElement.dataset.dragCursor).toBeUndefined()
  expect(sheet.style.translate).toBe('')
})

it('lets go of the resize cursor when the panel closes in the middle of a drag', () => {
  HTMLElement.prototype.setPointerCapture ??= () => {}
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } })
  const { container, unmount } = render(<QueryClientProvider client={client}><TorrentDetailsPanel torrent={torrent} onClose={() => {}} onDelete={() => {}} /></QueryClientProvider>)
  fireEvent.pointerDown(container.querySelector('.cursor-row-resize')!, { clientY: 300, pointerId: 1 })
  expect(document.documentElement.dataset.dragCursor).toBe('')
  unmount()
  expect(document.documentElement.dataset.dragCursor).toBeUndefined()
})
