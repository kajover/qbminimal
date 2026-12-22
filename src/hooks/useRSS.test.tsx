// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ getRSS: vi.fn() }))
vi.mock('@/lib/api', () => ({ qbitClient: api }))
import { useRSSFeeds, useRSSItems } from './useApi'

const answer = (isLoading: boolean, titles: string[]) => ({
  feeds: [{ uid: 'f', path: 'F', title: 'F', url: 'u', isLoading, unreadCount: titles.length, hasError: false }], folders: [],
  articles: { f: titles.map(title => ({ id: title, title, description: `<p>${title}</p>`, isRead: false })) },
})
beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

it('asks again while a feed loads, so its new articles show, with one request for both lists', async () => {
  api.getRSS.mockResolvedValue(answer(true, []))
  const client = new QueryClient()
  const { result } = renderHook(() => ({ feeds: useRSSFeeds().data?.feeds, items: useRSSItems('f').data }), { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> })
  await act(() => vi.advanceTimersByTimeAsync(100))
  expect(result.current.items).toEqual([])
  expect(api.getRSS).toHaveBeenCalledTimes(1)
  api.getRSS.mockResolvedValue(answer(false, ['new']))
  await act(() => vi.advanceTimersByTimeAsync(2500))
  expect(result.current.feeds?.[0].isLoading).toBe(false)
  expect(result.current.items?.[0].description).toBe('new')
  await act(() => vi.advanceTimersByTimeAsync(20_000))
  expect(api.getRSS).toHaveBeenCalledTimes(2)
})
