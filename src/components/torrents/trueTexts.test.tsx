// @vitest-environment jsdom
import { render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Megaphone } from 'lucide-react'
import type { ReactNode } from 'react'
import { expect, it, vi } from 'vitest'
import { qbitClient } from '@/lib/api'
import type { Torrent } from '@/types'
import { disguiseTorrents, setIncognito } from '@/lib/incognito'
import { useBulkActions } from './bulkActions'
import { SelectionBar } from './SelectionBar'
import { TorrentActions } from './TorrentActions'
import { ScheduledDeleteMark } from './ScheduledDeleteMark'
import { StatisticsView } from './TorrentStats'
import { TrackersTab } from './TrackersTab'

const limits = { ratio_limit: 1, seeding_time_limit: 10080, inactive_seeding_time_limit: -1, share_limit_action: 'Remove', seeding_time: 0 }

it('says whether a scheduled delete waits for one limit or for both', () => {
  const { rerender } = render(<ScheduledDeleteMark torrent={{ ...limits, share_limits_mode: 'MatchAll' } as Torrent} />)
  expect(screen.getByRole('img').getAttribute('aria-label')).toContain('Deleted after 7d of seeding and at ratio 1')
  rerender(<ScheduledDeleteMark torrent={{ ...limits, share_limits_mode: 'MatchAny' } as Torrent} />)
  expect(screen.getByRole('img').getAttribute('aria-label')).toContain('Deleted after 7d of seeding or at ratio 1')
})

it('shows numbers a tracker has not told as unknown, not as 0', async () => {
  vi.spyOn(qbitClient, 'getTorrentTrackers').mockResolvedValue([{ url: 'https://t.test/announce', status: 1, tier: 0, num_seeds: -1, num_leeches: 0, num_downloaded: -1, num_peers: -1, msg: '' }] as never)
  render(<QueryClientProvider client={new QueryClient()}><TrackersTab hash="a" /></QueryClientProvider>)
  expect((await screen.findAllByTitle('Seeds - · Peers 0')).length).toBeGreaterThan(0)
})

it('offers queue moves only with a queued torrent, and Reannounce only with one that runs', () => {
  const off = (torrents: Partial<Torrent>[]) => {
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
    const { result } = renderHook(() => useBulkActions(torrents.map((torrent, i) => ({ hash: `h${i}`, name: 'a', tags: '', ...torrent }) as Torrent), () => {}), { wrapper })
    return result.current.flatMap(group => group.entries).filter(entry => entry.disabled && /^(queue|reannounce)/.test(entry.id)).map(entry => entry.id)
  }
  expect(off([{ state: 'stoppedUP', priority: 0 }])).toEqual(['reannounce', 'queueTop', 'queueUp', 'queueDown', 'queueBottom', 'queuePosition'])
  expect(off([{ state: 'stoppedUP', priority: 0 }, { state: 'downloading', priority: 2 }])).toEqual([])
})

it('changes super seeding only for finished torrents, as qBittorrent does', async () => {
  const set = vi.spyOn(qbitClient, 'setSuperSeeding').mockResolvedValue(undefined)
  const entry = (torrents: Partial<Torrent>[]) => {
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
    const { result } = renderHook(() => useBulkActions(torrents.map((torrent, i) => ({ hash: `h${i}`, name: 'a', tags: '', state: 'uploading', ...torrent }) as Torrent), () => {}), { wrapper })
    return result.current.flatMap(group => group.entries).find(entry => entry.id === 'superSeeding')!
  }
  expect(entry([{ progress: 0.5, super_seeding: false }]).disabled).toBe(true)
  const mixed = entry([{ progress: 1, super_seeding: true }, { progress: 0.5, super_seeding: false }])
  expect(mixed).toMatchObject({ checked: true, disabled: false })
  mixed.onSelect!()
  await waitFor(() => expect(set).toHaveBeenCalledWith(['h0'], false))
})

it('greys out a pinned action that is not possible, with its label on hover', async () => {
  const onSelect = vi.fn()
  render(<SelectionBar label="Selected" count={1} total={1} inHeader={false} onWidth={() => {}} onPlace={() => {}} pinned={[
    { id: 'reannounce', label: 'Reannounce', icon: Megaphone, disabled: true, onSelect },
    { id: 'recheck', label: 'Recheck', icon: Megaphone, onSelect },
  ]} />)
  const off = screen.getByRole('button', { name: 'Reannounce' })
  expect(off).toHaveAttribute('aria-disabled', 'true')
  expect(screen.getByRole('button', { name: 'Recheck' })).not.toHaveAttribute('aria-disabled')
  const user = userEvent.setup()
  await user.hover(off)
  expect((await screen.findByRole('tooltip')).textContent).toBe('Reannounce')
  await user.click(off)
  expect(onSelect).not.toHaveBeenCalled()
})

it('can start a failed torrent, which qBittorrent then tries again', () => {
  const failed = { hash: 'a', name: 'a', state: 'missingFiles', tags: '', category: '', progress: 1, priority: 0, ratio: 1, completion_on: 1 } as Torrent
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { enabled: false } } })}><TorrentActions torrent={failed} /></QueryClientProvider>)
  expect(screen.getByRole('button', { name: 'Start' })).toBeEnabled()
})

it('hides a torrent named by its tracker in incognito mode', () => {
  disguiseTorrents([{ hash: 'n', name: 'Secret name', size: 1, save_path: '/d' } as Torrent])
  setIncognito(true)
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
  client.setQueryData(['torrent', 'n', 'trackers'], [{ url: 'https://t.test/a', status: 4, tier: 0, num_seeds: 0, num_leeches: 0, num_downloaded: 0, num_peers: 0, msg: 'Secret name is not registered' }])
  render(<QueryClientProvider client={client}><TrackersTab hash="n" /></QueryClientProvider>)
  expect(screen.getAllByText(/is not registered/)[0].textContent).not.toContain('Secret')
  setIncognito(false)
})

it('gives no time left with nothing left to download', async () => {
  for (const [left, shown] of [[0, false], [5e9, true]] as const) {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, enabled: false } } })
    const torrent = { hash: 'a', name: 'a', state: 'stalledUP', tags: '', category: '', progress: left ? 0.5 : 1, amount_left: left, size: 1, total_size: 1, downloaded: 1, uploaded: 1, dlspeed: 0, upspeed: 0, priority: 0, ratio: 1 }
    client.setQueryData(['torrents', 'maindata'], { rid: 1, torrents: { a: torrent }, serverState: { dl_info_speed: 0, up_info_speed: 0 }, trackers: {} })
    const { unmount } = render(<QueryClientProvider client={client}><StatisticsView /></QueryClientProvider>)
    expect(await screen.findByText('Left to download')).toBeInTheDocument()
    expect(!!screen.queryByText('Time left at this speed')).toBe(shown)
    unmount()
  }
})

it('names an inactive limit that deletes a torrent too', () => {
  const limits = { ratio_limit: 2, seeding_time_limit: -1, inactive_seeding_time_limit: 60, share_limit_action: 'Remove', share_limits_mode: 'MatchAny', seeding_time: 0 }
  const { rerender } = render(<ScheduledDeleteMark torrent={limits} />)
  expect(screen.getByRole('img').getAttribute('aria-label')).toMatch(/^Deleted at ratio 2\. Inactive time: 1h\. /)
  rerender(<ScheduledDeleteMark torrent={{ ...limits, inactive_seeding_time_limit: -1 }} />)
  expect(screen.getByRole('img').getAttribute('aria-label')).not.toContain('Inactive')
})
