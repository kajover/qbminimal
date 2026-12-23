// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { measureReach } from './detailsReach'

it('is the same however far the details are scrolled', () => {
  const box = document.createElement('div')
  box.innerHTML = '<div role="tabpanel" data-state="active"><p data-details-reach></p></div>'
  const panel = box.querySelector<HTMLElement>('[role=tabpanel]')!
  const at = (top: number, height: number) => () => ({ top, height, bottom: top + height }) as DOMRect
  box.getBoundingClientRect = at(100, 500)
  panel.getBoundingClientRect = at(150, 450)
  const mark = panel.querySelector('p')!
  mark.getBoundingClientRect = () => at(400 - panel.scrollTop, 20)()
  expect(measureReach(box)).toBe(336)
  panel.scrollTop = 900
  expect(measureReach(box)).toBe(336)
})
