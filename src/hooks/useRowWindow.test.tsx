// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { useRowWindow } from './useRowWindow'

it('still draws rows when the list gets shorter while scrolled far down', () => {
  const box = document.createElement('div')
  Object.defineProperty(box, 'clientHeight', { value: 370 })
  const scroller = { current: box }
  const { result, rerender } = renderHook(({ count }) => useRowWindow(scroller, count), { initialProps: { count: 5000 } })
  act(() => { box.scrollTop = 37 * 4000; box.dispatchEvent(new Event('scroll')) })
  expect(result.current.start).toBeGreaterThan(3900)
  rerender({ count: 400 })
  expect(result.current.start).toBeLessThan(400)
  expect(result.current.end).toBe(400)
  expect(result.current.before + (result.current.end - result.current.start) * 37 + result.current.after).toBe(37 * 400)
})

it('draws every row of a list short enough, so a fast scroll never shows an empty table', () => {
  vi.useFakeTimers()
  const scroller = { current: document.createElement('div') }
  const { result } = renderHook(() => useRowWindow(scroller, 200))
  // A screenful first, so the page opens at once.
  expect(result.current.end).toBeLessThan(60)
  act(() => { vi.runAllTimers() })
  expect(result.current).toEqual({ start: 0, end: 200, before: 0, after: 0 })
  vi.useRealTimers()
})

it('keeps rows drawn ahead of a scroll, and draws nothing for a few rows', () => {
  const box = document.createElement('div')
  Object.defineProperty(box, 'clientHeight', { value: 740 })
  let draws = 0
  vi.useFakeTimers()
  const scroller = { current: box }
  const { result } = renderHook(() => { draws++; return useRowWindow(scroller, 5000) })
  const scrollTo = (row: number) => act(() => { box.scrollTop = 37 * row; box.dispatchEvent(new Event('scroll')) })
  act(() => { vi.runAllTimers() })
  scrollTo(1000)
  expect(result.current.end - 1020).toBeGreaterThanOrEqual(80)
  const before = draws
  for (let row = 1001; row < 1010; row++) scrollTo(row)
  // React may draw once more before it sees nothing changed.
  expect(draws).toBeLessThanOrEqual(before + 1)
  scrollTo(900)
  expect(900 - result.current.start).toBeGreaterThanOrEqual(80)
  vi.useRealTimers()
})

it('names a row in view for Tab once the others are left out', () => {
  const box = document.createElement('div')
  Object.defineProperty(box, 'clientHeight', { value: 740 })
  const scroller = { current: box }
  const { result } = renderHook(() => useRowWindow(scroller, 5000))
  expect(result.current.visible).toBe(0)
  for (const row of [1000, 1009, 4980]) {
    act(() => { box.scrollTop = 37 * row; box.dispatchEvent(new Event('scroll')) })
    expect(result.current.visible).toBeGreaterThanOrEqual(row)
    expect(result.current.visible).toBeLessThan(row + 20)
  }
})
