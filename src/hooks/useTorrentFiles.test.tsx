// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ getTorrentFiles: vi.fn(), renameFile: vi.fn(async () => undefined) }))
vi.mock('@/lib/api', () => ({ qbitClient: api }))
import { useTorrentAction, useTorrentFiles } from './useApi'

const file = (progress: number, priority = 1) => ({ index: 0, name: 'a', size: 1, progress, priority })
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const asked = () => api.getTorrentFiles.mock.calls.length

beforeEach(() => { vi.useFakeTimers(); api.getTorrentFiles.mockReset() })
afterEach(() => vi.useRealTimers())

it('asks for a finished torrent\'s files once, and again while it is rechecked', async () => {
  api.getTorrentFiles.mockResolvedValue([file(1), file(0.2, 0)])
  const client = new QueryClient()
  const { rerender } = renderHook(({ finished }) => useTorrentFiles('h', finished), {
    initialProps: { finished: true },
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  })
  await pass(60_000)
  expect(asked()).toBe(1)
  rerender({ finished: false })
  await pass(10_500)
  expect(asked()).toBe(3)
})

it('keeps asking while a file still shows as unfinished', async () => {
  api.getTorrentFiles.mockResolvedValue([file(0.99)])
  const client = new QueryClient()
  renderHook(() => useTorrentFiles('h', true), { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> })
  await pass(10_500)
  expect(asked()).toBe(3)
})

it('asks again for a while after a change', async () => {
  api.getTorrentFiles.mockResolvedValue([file(1)])
  const client = new QueryClient()
  const { result } = renderHook(() => ({ files: useTorrentFiles('h', true), action: useTorrentAction() }), { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> })
  await pass(1000)
  await act(async () => { await Promise.all([result.current.action.mutateAsync({ work: () => api.renameFile(), failed: '' }), vi.advanceTimersByTimeAsync(10)]) })
  const before = asked()
  await pass(11_000)
  expect(asked()).toBe(before + 2)
  await pass(60_000)
  const settled = asked()
  await pass(60_000)
  expect(asked()).toBe(settled)
})
