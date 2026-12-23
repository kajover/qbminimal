// @vitest-environment jsdom
import { act, render } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

const answer = vi.hoisted(() => ({ data: { down: 2 * 1024 * 1024, up: 1024 }, isError: false }))
vi.mock('@/hooks/useApi', () => ({ useTotalSpeeds: () => ({ ...answer }) }))

const { TabSpeeds } = await import('./TabSpeeds')
const { setDisplayOption } = await import('@/lib/displayOptions')

it('shows the speeds as the tab title only while turned on', () => {
  document.title = 'qBittorrent'
  const { unmount } = render(<TabSpeeds />)
  expect(document.title).toBe('qBittorrent')
  act(() => setDisplayOption('tabSpeeds', true))
  expect(document.title).toBe('↓ 2 MB/s ↑ 1 KB/s')
  act(() => setDisplayOption('tabSpeeds', false))
  expect(document.title).toBe('qBittorrent')
  act(() => setDisplayOption('tabSpeeds', true))
  // Signed out.
  unmount()
  expect(document.title).toBe('qBittorrent')
  setDisplayOption('tabSpeeds', false)
})

it('shows no old speeds while qBittorrent can\'t be reached', () => {
  setDisplayOption('tabSpeeds', true)
  const { rerender, unmount } = render(<TabSpeeds />)
  expect(document.title).toBe('↓ 2 MB/s ↑ 1 KB/s')
  answer.isError = true
  rerender(<TabSpeeds />)
  expect(document.title).toBe('qBittorrent')
  unmount()
  setDisplayOption('tabSpeeds', false)
})
