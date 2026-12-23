import { expect, it } from 'vitest'
import { intoWindow } from './context-menu'

it('keeps a right-click menu inside a narrow window', () => {
  // Off the right, off the left, and one that fits.
  expect(intoWindow(171, 498, 375)).toBe(-131)
  expect(intoWindow(-141, 186, 375)).toBe(149)
  expect(intoWindow(20, 300, 375)).toBe(0)
  // As wide as the window: its start shows.
  expect(intoWindow(100, 480, 375)).toBe(-92)
})
