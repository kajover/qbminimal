// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { expect, it } from 'vitest'
import { useRowWindow } from './useRowWindow'

it('still draws rows when the list gets shorter while scrolled far down', () => {
  const box = document.createElement('div')
  Object.defineProperty(box, 'clientHeight', { value: 370 })
  const scroller = { current: box }
  const { result, rerender } = renderHook(({ count }) => useRowWindow(scroller, count), { initialProps: { count: 5000 } })
  act(() => { box.scrollTop = 37 * 4000; box.dispatchEvent(new Event('scroll')) })
  expect(result.current.start).toBeGreaterThan(3900)
  rerender({ count: 100 })
  expect(result.current.start).toBeLessThan(100)
  expect(result.current.end).toBe(100)
  expect(result.current.before + (result.current.end - result.current.start) * 37 + result.current.after).toBe(3700)
})
