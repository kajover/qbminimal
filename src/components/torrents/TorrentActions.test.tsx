// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, expect, it, vi } from 'vitest'
import { toast } from '@/hooks/use-toast'
import { qbitClient } from '@/lib/api'
import { setIncognito } from '@/lib/incognito'
import type { Torrent } from '@/types'
import { TorrentActions } from './TorrentActions'

afterEach(() => act(() => setIncognito(false)))

const torrent = { hash: 'h', name: 'debian.iso', comment: '', state: 'uploading', tags: '', save_path: '/data', priority: 0, dl_limit: 0, up_limit: 0 } as unknown as Torrent
const renderActions = () => {
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } })
  render(<QueryClientProvider client={client}><TorrentActions torrent={torrent} /></QueryClientProvider>)
}

it('offers the name and comment to change', () => {
  renderActions()
  expect(screen.getByLabelText('Name')).toBeEnabled()
  expect(screen.getByLabelText(/^Comment/)).toBeInTheDocument()
})

it('offers super seeding only once finished, with its explanation on hover either way', () => {
  const view = (progress: number) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { enabled: false } } })}><TorrentActions torrent={{ ...torrent, progress }} /></QueryClientProvider>
  const { rerender } = render(view(0.5))
  const button = () => screen.getByRole('button', { name: 'Super seeding' })
  expect(button()).toBeDisabled()
  expect(screen.getByTitle(/^Sends each peer different pieces/)).toContainElement(button())
  rerender(view(1))
  expect(button()).toBeEnabled()
})

it('changes neither in incognito mode, where both are stand-ins', () => {
  setIncognito(true)
  renderActions()
  expect(screen.getByLabelText('Name')).toBeDisabled()
  expect(screen.queryByLabelText(/^Comment/)).toBeNull()
})

it('sends a queue position past the end as the last place, and can send it again', async () => {
  const moveInQueue = vi.spyOn(qbitClient, 'moveInQueue').mockResolvedValue(undefined)
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } })
  const queued = { ...torrent, priority: 2 }
  client.setQueryData(['torrents', 'maindata'], { rid: 1, trackers: {}, serverState: {}, torrents: { a: { ...torrent, hash: 'a', priority: 1 }, h: queued, c: { ...torrent, hash: 'c', priority: 3 } } })
  const view = (shown: Torrent) => <QueryClientProvider client={client}><TorrentActions torrent={shown} /></QueryClientProvider>
  const { rerender } = render(view(queued))
  const field = () => screen.getByRole('spinbutton', { name: 'Queue position' })
  fireEvent.change(field(), { target: { value: '99' } })
  fireEvent.blur(field())
  await waitFor(() => expect(moveInQueue).toHaveBeenCalledTimes(1))
  expect(field()).toHaveValue(3)
  // Already last: nothing to do, and the field says where it is.
  rerender(view({ ...queued, priority: 3 }))
  await waitFor(() => expect(field()).toBeEnabled())
  fireEvent.change(field(), { target: { value: '99' } })
  fireEvent.blur(field())
  expect(field()).toHaveValue(3)
  expect(moveInQueue).toHaveBeenCalledTimes(1)
})

const renderLimit = (dl_limit: number) => {
  const set = vi.spyOn(qbitClient, 'setDownloadLimit').mockReset().mockResolvedValue(undefined)
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } })
  render(<QueryClientProvider client={client}><TorrentActions torrent={{ ...torrent, dl_limit }} /></QueryClientProvider>)
  const field = screen.getByLabelText(/^Download limit/)
  return { set, field, save: () => fireEvent.submit(field.closest('form')!) }
}

it('doesn\'t take an emptied limit for "no limit"', async () => {
  const { set, field, save } = renderLimit(500 * 1024)
  fireEvent.change(field, { target: { value: '' } })
  save()
  await act(async () => {})
  expect(set).not.toHaveBeenCalled()
})

it('leaves a limit alone that was saved as shown, in whole KiB', async () => {
  const { set, save } = renderLimit(1536)
  save()
  await act(async () => {})
  expect(set).not.toHaveBeenCalled()
})

it('never shows a small limit as 0, which means unlimited', () => {
  expect(renderLimit(300).field).toHaveValue(1)
})

it('keeps a queue position being typed while the torrent moves by itself', async () => {
  const moveInQueue = vi.spyOn(qbitClient, 'moveInQueue').mockReset().mockResolvedValue(undefined)
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } })
  client.setQueryData(['torrents', 'maindata'], { rid: 1, trackers: {}, serverState: {}, torrents: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`t${i}`, { ...torrent, hash: `t${i}`, priority: i + 1 }])) })
  const view = (priority: number) => <QueryClientProvider client={client}><TorrentActions torrent={{ ...torrent, priority }} /></QueryClientProvider>
  const { rerender } = render(view(6))
  const field = () => screen.getByRole('spinbutton', { name: 'Queue position' })
  // Untouched, it follows.
  rerender(view(5))
  expect(field()).toHaveValue(5)
  fireEvent.change(field(), { target: { value: '3' } })
  rerender(view(4))
  expect(field()).toHaveValue(3)
  fireEvent.blur(field())
  await waitFor(() => expect(moveInQueue).toHaveBeenCalledTimes(1))
  // Moved, it follows again.
  rerender(view(3))
  rerender(view(2))
  expect(field()).toHaveValue(2)
})

it('keeps the focus on the category and the queue buttons while a change is sent', async () => {
  let answer = () => {}
  const set = vi.spyOn(qbitClient, 'setCategory').mockReturnValue(new Promise<void>(resolve => { answer = resolve }))
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } })
  client.setQueryData(['categories'], { iso: { name: 'iso', savePath: '' } })
  render(<QueryClientProvider client={client}><TorrentActions torrent={{ ...torrent, priority: 2 }} /></QueryClientProvider>)
  const field = screen.getByLabelText('Category')
  fireEvent.change(field, { target: { value: 'iso' } })
  await waitFor(() => expect(set).toHaveBeenCalled())
  expect(field).toBeEnabled()
  expect(screen.getByRole('button', { name: 'Move up' })).toBeEnabled()
  expect(screen.getByRole('spinbutton', { name: 'Queue position' })).toBeEnabled()
  await act(async () => answer())
})

it('offers no recheck or reannounce that qBittorrent would ignore', () => {
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } })
  render(<QueryClientProvider client={client}><TorrentActions torrent={{ ...torrent, state: 'queuedDL', has_metadata: false }} /></QueryClientProvider>)
  expect(screen.getByRole('button', { name: 'Recheck' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Reannounce' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Reannounce' }).parentElement).toHaveAttribute('title', 'Queued')
})

it('says that a started torrent waits while all transfers are paused', async () => {
  vi.spyOn(qbitClient, 'resumeTorrents').mockResolvedValue()
  vi.spyOn(qbitClient, 'setForceStart').mockResolvedValue()
  const warning = vi.spyOn(toast, 'warning').mockReturnValue('')
  const success = vi.spyOn(toast, 'success').mockReturnValue('')
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } })
  client.setQueryData(['torrents', 'maindata'], { rid: 1, torrents: {}, trackers: {}, serverState: { session_state: true } })
  render(<QueryClientProvider client={client}><TorrentActions torrent={{ ...torrent, state: 'stoppedDL' }} /></QueryClientProvider>)
  fireEvent.click(screen.getByRole('button', { name: 'Start' }))
  await waitFor(() => expect(warning).toHaveBeenCalledTimes(1))
  fireEvent.click(screen.getByRole('button', { name: 'Force start' }))
  await waitFor(() => expect(warning).toHaveBeenCalledTimes(2))
  expect(success).not.toHaveBeenCalled()
})

it('takes Enter for a queue position past the end', async () => {
  const moveInQueue = vi.spyOn(qbitClient, 'moveInQueue').mockReset().mockResolvedValue(undefined)
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } })
  const queued = { ...torrent, priority: 2 }
  client.setQueryData(['torrents', 'maindata'], { rid: 1, trackers: {}, serverState: {}, torrents: { a: { ...torrent, hash: 'a', priority: 1 }, h: queued, c: { ...torrent, hash: 'c', priority: 3 } } })
  render(<QueryClientProvider client={client}><TorrentActions torrent={queued} /></QueryClientProvider>)
  const field = screen.getByRole<HTMLInputElement>('spinbutton', { name: 'Queue position' })
  fireEvent.change(field, { target: { value: '99' } })
  // As Enter does in a browser: the fields are checked first.
  act(() => field.form!.requestSubmit())
  await waitFor(() => expect(moveInQueue).toHaveBeenCalledTimes(1))
})
