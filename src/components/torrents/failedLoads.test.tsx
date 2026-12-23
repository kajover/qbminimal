// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactElement } from 'react'
import { forgetPages } from '@/hooks/useRemembered'
import { cleanup, act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ApiError, qbitClient } from '@/lib/api'
import { LogsView } from '@/components/logs/LogsView'
import { SettingsView } from '@/components/settings/SettingsView'
import { PeersTab } from './PeersTab'
import { PieceBar } from './PieceBar'
import { TorrentContentTab } from './TorrentContentTab'
import { TorrentCreator } from './TorrentCreator'
import { TrackersTab } from './TrackersTab'

const show = (page: ReactElement, client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) => {
  render(<QueryClientProvider client={client}>{page}</QueryClientProvider>)
  return client
}
afterEach(() => localStorage.clear())

// A failed request says so, and one failed refresh takes nothing away that was already shown.
const settle = () => act(() => new Promise<void>(resolve => { setTimeout(resolve, 30) }))
const lost = () => Promise.reject(new Error('Failed to fetch'))

it('says that the files couldn\'t be loaded, not that there are none', async () => {
  vi.spyOn(qbitClient, 'getTorrentFiles').mockImplementation(lost)
  show(<TorrentContentTab hash="h" />)
  expect(await screen.findByText('Couldn\'t load files')).toBeInTheDocument()
  expect(screen.queryByText('No files yet')).toBeNull()
})

it('keeps the pieces after a failed refresh', async () => {
  const pieces = vi.spyOn(qbitClient, 'getPieceStates').mockResolvedValue([2, 0])
  const client = show(<PieceBar hash="h" torrentComplete={false} />)
  await screen.findByText('1 of 2 pieces')
  pieces.mockImplementation(lost)
  await client.refetchQueries({ queryKey: ['torrent', 'h', 'pieces'] })
  expect(client.getQueryState(['torrent', 'h', 'pieces'])?.status).toBe('error')
  await settle()
  expect(screen.getByText('1 of 2 pieces')).toBeInTheDocument()
})

const load = vi.spyOn(qbitClient, 'getPreferences')
it('keeps the settings form after a failed refresh', async () => {
  load.mockResolvedValue({ save_path: '/data' })
  const client = show(<SettingsView />)
  fireEvent.click(screen.getByRole('button', { name: 'Downloads' }))
  expect(await screen.findByDisplayValue('/data')).toBeInTheDocument()
  load.mockImplementation(lost)
  await client.refetchQueries()
  await settle()
  expect(client.getQueryCache().getAll().some(query => query.state.status === 'error' && 'save_path' in (query.state.data as object ?? {}))).toBe(true)
  expect(screen.getByDisplayValue('/data')).toBeInTheDocument()
})

// The client keeps each method it hands out, so it's replaced once.
const tasks = vi.spyOn(qbitClient, 'getTorrentCreatorTasks')
it.each([[404, 1], [500, 0]])('blames an old version only when qBittorrent lacks the creator (%s)', async (status, times) => {
  tasks.mockRejectedValue(new ApiError(status, 'no'))
  const client = show(<TorrentCreator />)
  await waitFor(() => expect(client.getQueryState(['torrentCreator', 'tasks'])?.status).toBe('error'))
  await settle()
  expect(screen.queryAllByText('Torrent creation needs qBittorrent 5.0 or newer.')).toHaveLength(times)
})

it('names every tracker state qBittorrent has', async () => {
  const tracker = { tier: 0, num_peers: 0, num_seeds: 0, num_downloaded: 0, msg: '' }
  vi.spyOn(qbitClient, 'getTorrentTrackers').mockResolvedValue([
    { ...tracker, url: 'https://a.test/announce', status: 5 }, { ...tracker, url: 'https://b.test/announce', status: 6 }, { ...tracker, url: 'https://c.test/announce', status: 2, updating: true },
  ])
  show(<TrackersTab hash="h" />)
  for (const name of ['Tracker error', 'Unreachable', 'Updating']) expect((await screen.findAllByText(name)).length).toBeGreaterThan(0)
})

it('says that the peer log couldn\'t be loaded, not that nothing matches', async () => {
  vi.spyOn(qbitClient, 'getLogs').mockResolvedValue([])
  vi.spyOn(qbitClient, 'getPeerLog').mockImplementation(lost)
  show(<LogsView />)
  await screen.findByText('No matching entries')
  fireEvent.click(screen.getByRole('button', { name: /^Levels/ }))
  fireEvent.click(await screen.findByRole('checkbox', { name: /peer/i }))
  expect(await screen.findByText('Couldn\'t load the log')).toBeInTheDocument()
})

it('has the browser ask before settings not saved yet are lost, and only then', async () => {
  load.mockResolvedValue({ save_path: '/data' })
  show(<SettingsView />)
  fireEvent.click(screen.getByRole('button', { name: 'Downloads' }))
  const field = await screen.findByDisplayValue('/data')
  const asks = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
  expect(asks()).toBe(false)
  fireEvent.change(field, { target: { value: '/other' } })
  expect(asks()).toBe(true)
  fireEvent.change(field, { target: { value: '/data' } })
  expect(asks()).toBe(false)
})

it('has it ask on the other pages too', async () => {
  load.mockResolvedValue({ save_path: '/data' })
  show(<SettingsView />)
  if (!screen.queryByDisplayValue('/data')) fireEvent.click(screen.getByRole('button', { name: 'Downloads' }))
  fireEvent.change(await screen.findByDisplayValue('/data'), { target: { value: '/other' } })
  cleanup()
  const asks = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
  expect(asks()).toBe(true)
  forgetPages()
  expect(asks()).toBe(false)
})

it('counts no files, peers or trackers it could not load', async () => {
  vi.spyOn(qbitClient, 'getTorrentFiles').mockImplementation(lost)
  vi.spyOn(qbitClient, 'getTorrentPeers').mockImplementation(lost)
  vi.spyOn(qbitClient, 'getTorrentTrackers').mockImplementation(lost)
  show(<><TorrentContentTab hash="x" /><PeersTab hash="x" /><TrackersTab hash="x" /></>)
  for (const text of ['files', 'peers', 'trackers']) await screen.findByText(`Couldn't load ${text}`)
  expect(screen.queryByText(/^0 /)).toBeNull()
})
