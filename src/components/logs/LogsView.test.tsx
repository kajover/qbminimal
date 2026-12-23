// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { expect, it, vi } from 'vitest'
import { qbitClient } from '@/lib/api'
import { LogsView } from './LogsView'

it('keeps an exported log\'s address until the browser has read it', async () => {
  vi.spyOn(qbitClient, 'getLogs').mockResolvedValue([{ id: 0, timestamp: 1, type: 1, message: 'qBittorrent started' }])
  const revoke = vi.fn()
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:log', revokeObjectURL: revoke }))
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><LogsView /></QueryClientProvider>)
  await screen.findByText('qBittorrent started')
  fireEvent.keyDown(screen.getByRole('button', { name: 'Settings' }), { key: 'Enter' })
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Export logs' }))
  vi.useFakeTimers()
  fireEvent.click(screen.getByRole('button', { name: 'Export' }))
  expect(click).toHaveBeenCalledTimes(1)
  expect(revoke).not.toHaveBeenCalled()
  vi.runAllTimers()
  expect(revoke).toHaveBeenCalledWith('blob:log')
  vi.useRealTimers()
})
