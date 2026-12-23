// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { expect, it } from 'vitest'
import { useSelection } from './useSelection'

it('lets go of keys after its page was left, and on one opened anew', () => {
  const show = () => renderHook(() => useSelection(['a', 'b', 'c'], 'test.selected'))
  const first = show()
  act(() => first.result.current.replace(['a', 'b', 'c']))
  first.unmount()
  act(() => first.result.current.remove(['a']))
  const second = show()
  expect([...second.result.current.selected]).toEqual(['b', 'c'])
  act(() => first.result.current.remove(['b']))
  expect([...second.result.current.selected]).toEqual(['c'])
})
