import { startTransition, useEffect, useLayoutEffect, useState, type RefObject } from 'react'

// Long lists draw only the rows near the view. Browsers scroll without waiting for the page, so rows
// drawn too late leave the table empty: lists up to 300 (as many as the cards draw at once) draw
// every row, and longer ones several screens ahead.
const ALL_ROWS_UP_TO = 300
// The same above and below, so turning around in a scroll finds its rows drawn too.
const EXTRA_ROWS = 80
// Rows are added this many at a time, so most of a scroll draws nothing at all.
const STEP = 10
// Until a row is measured: a table row with 14px text and its padding.
const ROW_HEIGHT = 37
// A compact row, the lowest there is.
const LOWEST_ROW = 25

// `visible` is a row in view, given when others are left out.
export interface RowWindow { start: number; end: number; before: number; after: number; visible?: number }

export function useRowWindow(scroller: RefObject<HTMLElement | null>, count: number): RowWindow {
  const [view, setView] = useState({ top: 0, height: 0, row: ROW_HEIGHT })
  const windowed = count > ALL_ROWS_UP_TO
  // A screenful first, so the page opens at once; the other rows follow straight after, at low
  // priority, so a tap in the meantime isn't held up.
  const [opened, setOpened] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => startTransition(() => setOpened(true)))
    return () => window.clearTimeout(timer)
  }, [])
  useLayoutEffect(() => {
    const box = scroller.current
    if (!box || !windowed) return
    let row = ROW_HEIGHT
    let height = 0
    const place = () => {
      const top = Math.floor(box.scrollTop / row / STEP) * STEP * row
      setView(current => (top === current.top && height === current.height && row === current.row ? current : { top, height, row }))
    }
    // Only when a size changes: measuring a row on each scroll event made a scroll wait for it.
    const measure = () => {
      // A drawn row, not the space standing in for the rows above.
      row = box.querySelector('tbody tr:not([aria-hidden])')?.getBoundingClientRect().height || ROW_HEIGHT
      height = box.clientHeight
      place()
    }
    measure()
    box.addEventListener('scroll', place, { passive: true })
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    // The table too: compact rows and a larger text size change its rows, not the box.
    if (box.firstElementChild) observer.observe(box.firstElementChild)
    return () => {
      box.removeEventListener('scroll', place)
      observer.disconnect()
    }
  }, [scroller, windowed])
  if (!windowed) {
    const end = opened ? count : Math.min(count, Math.ceil(window.innerHeight / LOWEST_ROW))
    return { start: 0, end, before: 0, after: (count - end) * ROW_HEIGHT }
  }
  // Before the first measurement, a screenful of rows from the top.
  const shown = Math.ceil((view.height || 1000) / view.row) + STEP
  // Never past the end: a list that got shorter while scrolled far down would show nothing.
  const first = Math.min(Math.round(view.top / view.row), Math.max(0, count - shown))
  const extra = opened ? EXTRA_ROWS : STEP
  const start = Math.max(0, first - extra)
  const end = Math.min(count, first + shown + extra)
  // The view starts up to a step below `first`.
  return { start, end, before: start * view.row, after: (count - end) * view.row, visible: Math.min(first + (first && STEP), end - 1) }
}

// Brings a row that may not be drawn yet into view, then hands it over once it is.
export function revealRow(index: number, hash: string, then: (row: HTMLElement) => void): void {
  const found = () => document.querySelector<HTMLElement>(`[data-hash="${hash}"]`)
  const row = found()
  if (row) return then(row)
  const box = document.querySelector<HTMLElement>('[data-row-scroller]')
  const height = document.querySelector('tbody tr[data-hash]')?.getBoundingClientRect().height || ROW_HEIGHT
  // Cards have no row window: they're drawn in a moment when the list grows to them.
  if (!box) { requestAnimationFrame(() => requestAnimationFrame(() => { const next = found(); if (next) then(next) })); return }
  box.scrollTop = index * height
  // Drawn after the scroll has been measured and the rows redrawn.
  requestAnimationFrame(() => requestAnimationFrame(() => { const next = found(); if (next) then(next) }))
}
