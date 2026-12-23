// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { copyText } from './clipboard'

afterEach(() => { document.body.innerHTML = '' })

// On plain HTTP there's no navigator.clipboard. An open dialog takes the focus back at once from
// anything outside it, and the browser then copies nothing.
it('copies the text from inside an open dialog on plain HTTP, and gives the focus back', async () => {
  document.body.innerHTML = '<div role="dialog"><button>Copy</button></div>'
  const dialog = document.querySelector('[role="dialog"]')!
  const button = dialog.querySelector('button')!
  button.focus()
  const keep = (event: FocusEvent) => { if (!dialog.contains(event.target as Node)) button.focus() }
  document.addEventListener('focusin', keep)
  let copied = ''
  document.execCommand = vi.fn(() => {
    const field = document.activeElement
    copied = field instanceof HTMLTextAreaElement ? field.value : ''
    return true
  })
  expect(await copyText('the message')).toBe(true)
  document.removeEventListener('focusin', keep)
  expect(copied).toBe('the message')
  expect(document.activeElement).toBe(button)
  expect(document.querySelector('textarea')).toBeNull()
})

it('puts the text in the copy itself, wherever the focus is', async () => {
  const setData = vi.fn()
  document.execCommand = vi.fn(() => {
    const event = new Event('copy', { cancelable: true, bubbles: true })
    Object.assign(event, { clipboardData: { setData } })
    document.body.dispatchEvent(event)
    return true
  })
  await copyText('magnet:?xt=1')
  expect(setData).toHaveBeenCalledWith('text/plain', 'magnet:?xt=1')
  // Only for this copy: the next one, by hand, is the page's own again.
  setData.mockClear()
  document.execCommand('copy')
  expect(setData).not.toHaveBeenCalled()
})
