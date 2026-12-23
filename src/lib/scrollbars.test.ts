// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { startScrollbars } from './scrollbars'

it('shows the bar along the edge, also with the pointer over an icon there', () => {
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => { run(); return 0 })
  document.body.innerHTML = '<div id="box" style="overflow-y: auto"><button><svg><path></path></svg></button></div><p>beside</p>'
  const box = document.getElementById('box')!
  // jsdom has no layout: a box of 100 by 100 with 500 to scroll.
  Object.defineProperties(box, { clientWidth: { value: 100 }, clientHeight: { value: 100 }, scrollHeight: { value: 500 }, scrollWidth: { value: 100 } })
  box.getBoundingClientRect = () => new DOMRect(0, 0, 100, 100)
  startScrollbars()
  const bar = document.querySelector<HTMLElement>('.overlay-scrollbar')!
  const move = (over: Element, x: number) => over.dispatchEvent(Object.assign(new MouseEvent('pointermove', { bubbles: true, clientX: x, clientY: 50 }), { pointerType: 'mouse' }))
  move(document.querySelector('path')!, 95)
  expect(bar.dataset.shown).toBe('')
  move(document.querySelector('path')!, 50)
  expect(bar.dataset.shown).toBeUndefined()
  move(document.querySelector('button')!, 95)
  expect(bar.dataset.shown).toBe('')
  vi.unstubAllGlobals()
})
