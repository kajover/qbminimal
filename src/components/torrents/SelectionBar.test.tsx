// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { Star } from 'lucide-react'
import { afterEach, expect, it, vi } from 'vitest'
import { SelectionBar } from './SelectionBar'

afterEach(() => { vi.restoreAllMocks(); document.documentElement.style.fontSize = '' })

it('needs the same width however many pinned buttons fit, at a larger text size too', () => {
  // 125%: each button is 40px instead of 32.
  document.documentElement.style.fontSize = '20px'
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return { width: this.tagName === 'BUTTON' ? 40 : 30 } as DOMRect
  })
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.tagName === 'BUTTON' ? 40 : 30
  })
  // Room for the count and two of the four buttons.
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(115)
  const onWidth = vi.fn()
  const pinned = ['a', 'b', 'c', 'd'].map(id => ({ id, label: id, icon: Star, onSelect: () => {} }))
  render(<SelectionBar label="Selected" count={1} total={4} pinned={pinned} inHeader={false} onWidth={onWidth} onPlace={() => {}} />)
  expect(screen.getAllByRole('button')).toHaveLength(2)
  expect(new Set(onWidth.mock.calls.map(([width]) => width))).toEqual(new Set([190]))
})

it('keeps its place and its buttons while hidden behind maximized details', () => {
  // jsdom lays nothing out, so everything is 0 wide, as in a hidden page.
  const onWidth = vi.fn()
  const pinned = ['a', 'b'].map(id => ({ id, label: id, icon: Star, onSelect: () => {} }))
  render(<SelectionBar label="Selected" count={1} total={4} pinned={pinned} inHeader={false} onWidth={onWidth} onPlace={() => {}} />)
  expect(screen.getAllByRole('button')).toHaveLength(2)
  expect(onWidth).not.toHaveBeenCalled()
})
