// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useDefaultView } from './useDefaultView'

afterEach(() => vi.unstubAllGlobals())

// Answers the two media queries as a browser of this size would.
const on = (width: number, height: number, touch: boolean, screen = [width, height]) => {
  vi.stubGlobal('screen', { width: screen[0], height: screen[1] })
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(pointer: coarse)' ? touch : query.split(',').some(part => width >= Number(/min-width: (\d+)/.exec(part)?.[1] ?? 0) && height >= Number(/min-height: (\d+)/.exec(part)?.[1] ?? 0)),
    addEventListener: () => {}, removeEventListener: () => {},
  }))
  return renderHook(() => useDefaultView()).result.current
}

it.each([
  ['a phone', 390, 844, true, 'cards'],
  ['a phone held sideways', 956, 440, true, 'cards'],
  ['a small tablet', 744, 1133, true, 'table'],
  ['an unfolded phone', 670, 960, true, 'table'],
  ['a tablet sideways', 1180, 820, true, 'table'],
  ['a computer', 1440, 900, false, 'table'],
] as const)('%s starts with its own view', (_name, width, height, touch, view) => expect(on(width, height, touch)).toBe(view))

it('shows cards where a window is too narrow for the table', () => {
  expect(on(500, 800, false, [1440, 900])).toBe('cards')
  expect(on(375, 1024, true, [1024, 1366])).toBe('cards')
})
