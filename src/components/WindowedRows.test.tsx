// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { WindowedRows } from './WindowedRows'

// jsdom lays nothing out: each row is 20px here, and the list starts at -scrolled.
let scrolled = 0
beforeEach(() => {
  scrolled = 0
  const height = (chunk: Element) => (chunk as HTMLElement).style.height ? parseFloat((chunk as HTMLElement).style.height) : chunk.querySelectorAll('p').length * 20
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList)
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const above = [...(this.parentElement?.children ?? [])]
    const top = above.slice(0, above.indexOf(this)).reduce((sum, chunk) => sum + height(chunk), -scrolled)
    return { top, bottom: top + height(this), height: height(this) } as DOMRect
  })
})
afterEach(() => vi.restoreAllMocks())

const rows = (count: number) => Array.from({ length: count }, (_, i) => i)
const list = (count: number) => <WindowedRows rows={rows(count)} render={row => <p key={row}>row {row} <input aria-label={`field ${row}`} /></p>} />
const scrollTo = (top: number) => act(() => { scrolled = top; document.dispatchEvent(new Event('scroll')) })
const drawn = () => screen.queryAllByText(/^row/).map(row => Number(row.textContent!.slice(4)))

it('draws every row of a short list', () => {
  render(list(100))
  expect(drawn()).toEqual(rows(100))
})

it('draws only the rows near the window, following the scroll to the end and back', () => {
  render(list(5000))
  expect(drawn()[0]).toBe(0)
  expect(drawn().length).toBeLessThan(200)
  scrollTo(40_000)
  expect(drawn()).toContain(2000)
  expect(drawn()).not.toContain(0)
  expect(drawn().length).toBeLessThan(200)
  scrollTo(99_500)
  expect(drawn()).toContain(4999)
  scrollTo(0)
  expect(drawn()).toContain(0)
})

it('keeps the rows with the focus, so nothing typed is lost', () => {
  render(list(5000))
  act(() => screen.getByLabelText('field 3').focus())
  scrollTo(40_000)
  expect(document.activeElement).toBe(screen.getByLabelText('field 3'))
  expect(drawn()).toContain(2000)
})

it('shows rows again when the list gets shorter while scrolled far down', () => {
  const { rerender } = render(list(5000))
  scrollTo(40_000)
  scrolled = 0
  rerender(list(150))
  expect(drawn()).toContain(0)
})
