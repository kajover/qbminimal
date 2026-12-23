// @vitest-environment jsdom
import { fireEvent, render } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { usePageKeys } from './pageKeys'
import { MENU_PAGES } from './navigation'

const open = vi.fn()
function Page() {
  usePageKeys(open)
  return null
}

it('goes to a page by G and its number, also where a digit needs Shift or the letters are Russian', () => {
  render(<Page />)
  const press = (key: string, code: string, shiftKey = false) => fireEvent.keyDown(document.body, { key, code, shiftKey })
  press('g', 'KeyG')
  press('Shift', 'ShiftLeft', true)
  press('2', 'Digit2', true)
  expect(open).toHaveBeenLastCalledWith(MENU_PAGES[1].id)
  press('п', 'KeyG')
  press('3', 'Digit3')
  expect(open).toHaveBeenLastCalledWith(MENU_PAGES[2].id)
  press('g', 'KeyG')
  press('x', 'KeyX')
  press('1', 'Digit1')
  expect(open).toHaveBeenCalledTimes(2)
})
