// @vitest-environment jsdom
import { render, renderHook, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Megaphone } from 'lucide-react'
import type { ReactNode } from 'react'
import { expect, it, vi } from 'vitest'
import { qbitClient } from '@/lib/api'
import type { Torrent } from '@/types'
import { useBulkActions } from './bulkActions'
import { ScheduledDeleteMark } from './ScheduledDeleteMark'
import { SelectionBar } from './SelectionBar'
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

it('greys out a pinned action that is not possible', () => {
  const onSelect = vi.fn()
  render(<SelectionBar label="Selected" count={1} total={1} inHeader={false} onWidth={() => {}} onPlace={() => {}} pinned={[
    { id: 'reannounce', label: 'Reannounce', icon: Megaphone, disabled: true, onSelect },
    { id: 'recheck', label: 'Recheck', icon: Megaphone, onSelect },
  ]} />)
  expect(screen.getByRole('button', { name: 'Reannounce' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Recheck' })).toBeEnabled()
})
