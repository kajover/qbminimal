// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { ScanDirsEditor } from './CustomFields'

it('marks a watched folder left without a path, but not while it is typed in', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const page = document.body.appendChild(document.createElement('div'))
  const root = createRoot(page)
  act(() => root.render(<ScanDirsEditor value={{ '/watch': '' }} onChange={() => undefined} />))
  // The one saved to another folder, without that folder.
  expect(page.textContent).toContain('Enter the folder to save to.')
  act(() => [...page.querySelectorAll('button')].find(button => button.textContent?.includes('Add folder'))!.click())
  const added = [...page.querySelectorAll<HTMLInputElement>('[aria-label="Watched folder"]')][1]
  expect(document.activeElement).toBe(added)
  expect(page.textContent).not.toContain('Without one')
  act(() => added.blur())
  expect(page.textContent).toContain('Without one')
  expect(added.getAttribute('aria-invalid')).toBe('true')
  act(() => root.unmount())
})
