// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { Folder } from 'lucide-react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { FilterItem } from './FilterSidebarParts'
import { SlidingCount, SlidingCountText } from './SlidingCount'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

const number = (container: HTMLElement) => container.querySelector('span')!

it('slides up when the count grows and down when it shrinks, but not when it first shows', () => {
  const { container, rerender } = render(<SlidingCount count={9} />)
  expect(number(container)).not.toHaveClass('count-up')
  expect(number(container)).not.toHaveClass('count-down')
  rerender(<SlidingCount count={10} />)
  expect(number(container)).toHaveClass('count-up')
  rerender(<SlidingCount count={3} />)
  expect(number(container)).toHaveClass('count-down')
  expect(number(container)).not.toHaveClass('count-up')
})

it('stays as it is when drawn again with the same count', () => {
  const { container, rerender } = render(<SlidingCount count={1} />)
  rerender(<SlidingCount count={2} />)
  const before = number(container)
  rerender(<SlidingCount count={2} />)
  expect(number(container)).toBe(before)
})

it('shows only the newest number after quick changes, each starting over', () => {
  const { container, rerender } = render(<SlidingCount count={1} />)
  for (const count of [2, 3, 4, 3, 12]) {
    const before = number(container)
    rerender(<SlidingCount count={count} />)
    expect(container).toHaveTextContent(new RegExp(`^${count}$`))
    expect(number(container)).not.toBe(before)
    act(() => { vi.advanceTimersByTime(50) })
  }
  expect(number(container)).toHaveClass('count-up')
})

it('is still afterwards, so it does not slide again after being hidden', () => {
  const { container, rerender } = render(<SlidingCount count={1} />)
  rerender(<SlidingCount count={2} />)
  const sliding = number(container)
  act(() => { vi.advanceTimersByTime(500) })
  expect(number(container)).toBe(sliding)
  expect(number(container)).not.toHaveClass('count-up')
})

it('keeps the words around the number', () => {
  const { container, rerender } = render(<SlidingCountText text="3 new" count={3} />)
  rerender(<SlidingCountText text="Neu: 2 Artikel" count={2} />)
  expect(container).toHaveTextContent(/^Neu: 2 Artikel$/)
  expect(number(container)).toHaveTextContent(/^2$/)
})

it('is read once, and a filter\'s count slides only where asked', () => {
  const item = (count: number, slides: boolean) => <ul><FilterItem icon={Folder} label="Films" count={count} slides={slides} checked={false} onToggle={() => {}} /></ul>
  const { container, rerender } = render(item(4, true))
  rerender(item(5, true))
  expect(screen.getByRole('checkbox')).toHaveAccessibleName(/^Films ?5$/)
  expect(container.querySelector('.count-up')).toHaveTextContent('5')
  rerender(item(6, false))
  expect(container.querySelector('.count-up')).toBeNull()
})
