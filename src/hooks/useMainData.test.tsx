// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ getMainData: vi.fn() }))
vi.mock('@/lib/api', () => ({ qbitClient: api }))
import { setFinishNotices } from '@/lib/notify'
import { QUERY_DEFAULTS } from '@/lib/queryDefaults'
import { useTorrents } from './useApi'

const shown: { title: string; body?: string }[] = []
class FakeNotification {
  static permission = 'granted'
  constructor(title: string, options?: NotificationOptions) { shown.push({ title, body: options?.body }) }
}
let visibility: DocumentVisibilityState = 'visible'
const setVisibility = (next: DocumentVisibilityState) => act(async () => { visibility = next; document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('visibilitychange')); await vi.advanceTimersByTimeAsync(0) })
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const torrent = (progress: number) => ({ rid: 1, full_update: false, torrents: { h: { name: 'alpha', state: progress < 1 ? 'downloading' : 'uploading', progress, size: 1, downloaded: 1 } } })

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('Notification', FakeNotification)
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
  api.getMainData.mockReset().mockResolvedValue(torrent(0.5))
  shown.length = 0
  visibility = 'visible'
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

const start = async () => {
  const client = new QueryClient()
  renderHook(() => useTorrents(), { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> })
  await pass(100)
  return client
}

it('says a torrent finished while the tab is in the background', async () => {
  await start()
  await act(async () => { await setFinishNotices(true) })
  await setVisibility('hidden')
  api.getMainData.mockResolvedValue(torrent(1))
  await pass(11_000)
  expect(shown).toEqual([{ title: 'Download finished', body: 'alpha' }])
})

it('stops asking in the background without the notice, and asks at once when shown again', async () => {
  await start()
  await act(async () => { await setFinishNotices(false) })
  await setVisibility('hidden')
  await pass(3000)
  const before = api.getMainData.mock.calls.length
  await pass(60_000)
  expect(api.getMainData).toHaveBeenCalledTimes(before)
  await setVisibility('visible')
  expect(api.getMainData).toHaveBeenCalledTimes(before + 1)
})

it('asks for the tags and categories again when qBittorrent says they changed', async () => {
  const client = await start()
  const again = vi.spyOn(client, 'invalidateQueries')
  await pass(2000)
  expect(again).not.toHaveBeenCalled()
  api.getMainData.mockResolvedValueOnce({ rid: 1, tags: ['holiday'] })
  await pass(2000)
  expect(again.mock.calls).toEqual([[{ queryKey: ['tags'] }]])
  api.getMainData.mockResolvedValueOnce({ rid: 1, categories_removed: ['old'] })
  await pass(2000)
  expect(again).toHaveBeenLastCalledWith({ queryKey: ['categories'] })
})

it('goes on asking in the background after a request failed', async () => {
  await start()
  await act(async () => { await setFinishNotices(true) })
  await setVisibility('hidden')
  api.getMainData.mockRejectedValueOnce(new Error('asleep'))
  await pass(11_000)
  api.getMainData.mockResolvedValue(torrent(1))
  await pass(21_000)
  expect(shown).toEqual([{ title: 'Download finished', body: 'alpha' }])
})

it('goes on asking when the browser says it is offline, as qBittorrent may be on this computer', async () => {
  const client = new QueryClient({ defaultOptions: QUERY_DEFAULTS })
  renderHook(() => useTorrents(), { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> })
  await pass(100)
  act(() => onlineManager.setOnline(false))
  const before = api.getMainData.mock.calls.length
  await pass(5000)
  act(() => onlineManager.setOnline(true))
  expect(api.getMainData.mock.calls.length).toBeGreaterThan(before + 1)
})
