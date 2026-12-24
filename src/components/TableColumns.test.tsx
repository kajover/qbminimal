// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { useRef } from 'react'
import { describe, expect, it } from 'vitest'
import { scrollToTitle, useTitleScroll } from './TableColumns'

describe('scrollToTitle', () => {
  // 1000 wide, 400 of it in view, 40 of that taken by the checkboxes.
  const view = { scroll: 200, room: 400, total: 1000, pinned: 40, rtl: false }

  it('leaves a title in view alone', () => {
    expect(scrollToTitle({ left: 240, width: 360 }, view)).toBe(0)
  })
  it('brings one from either side whole into view, clear of the checkboxes', () => {
    expect(scrollToTitle({ left: 550, width: 100 }, view)).toBe(50)
    expect(scrollToTitle({ left: 210, width: 100 }, view)).toBe(-30)
  })
  it('counts from the right end in a right-to-left language', () => {
    // In view: from 400 to 760, the checkboxes' 40 left out.
    const rtl = { ...view, scroll: -200, rtl: true }
    expect(scrollToTitle({ left: 400, width: 360 }, rtl)).toBe(0)
    expect(scrollToTitle({ left: 300, width: 100 }, rtl)).toBe(-100)
    expect(scrollToTitle({ left: 700, width: 100 }, rtl)).toBe(40)
  })
})

function Table() {
  const head = useRef<HTMLDivElement>(null)
  const rows = useRef<HTMLDivElement>(null)
  const { follow, onScroll, onFocus } = useTitleScroll(head, rows)
  return (
    <>
      <div ref={head} data-testid="titles" onScroll={onScroll} onFocus={onFocus} />
      <div ref={rows} data-testid="rows" onScroll={follow} />
    </>
  )
}

it('keeps the titles over their columns when the browser scrolls only them', () => {
  render(<Table />)
  const [titles, rows] = [screen.getByTestId('titles'), screen.getByTestId('rows')]
  rows.scrollLeft = 120
  fireEvent.scroll(rows)
  expect(titles.scrollLeft).toBe(120)
  titles.scrollLeft = 637
  fireEvent.scroll(titles)
  expect(titles.scrollLeft).toBe(120)
})
