// @vitest-environment jsdom
import { fireEvent, renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { useListShortcuts } from './useListShortcuts'

it('inverts the selection with Ctrl+I, and leaves the browser its Ctrl+Shift+I', () => {
  const invertSelection = vi.fn()
  renderHook(() => useListShortcuts({ invertSelection } as unknown as Parameters<typeof useListShortcuts>[0]))
  fireEvent.keyDown(document.body, { key: 'i', code: 'KeyI', ctrlKey: true })
  expect(invertSelection).toHaveBeenCalledTimes(1)
  expect(fireEvent.keyDown(document.body, { key: 'I', code: 'KeyI', ctrlKey: true, shiftKey: true })).toBe(true)
  expect(invertSelection).toHaveBeenCalledTimes(1)
})
