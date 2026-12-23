// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { expect, it, vi } from 'vitest'
import { qbitClient } from '@/lib/api'
import { SearchPluginsDialog } from './SearchPluginsDialog'

it('goes on looking for a plugin being installed after the dialog was closed', async () => {
  const list = vi.spyOn(qbitClient, 'searchPlugins').mockResolvedValue([])
  const install = vi.spyOn(qbitClient, 'installSearchPlugin').mockResolvedValue(undefined)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const page = (open: boolean) => <QueryClientProvider client={client}><SearchPluginsDialog open={open} onOpenChange={() => {}} /></QueryClientProvider>
  const { rerender } = render(page(true))
  await userEvent.type(await screen.findByRole('textbox'), 'https://example.org/a.py{Enter}')
  await waitFor(() => expect(install).toHaveBeenCalled())
  rerender(page(false))
  await new Promise(resolve => setTimeout(resolve, 100))
  const before = list.mock.calls.length
  await waitFor(() => expect(list.mock.calls.length).toBeGreaterThan(before), { timeout: 3500 })
})

it('keeps the focus on a plugin while it is switched on or off', async () => {
  vi.spyOn(qbitClient, 'searchPlugins').mockResolvedValue([{ name: 'a', fullName: 'A', enabled: true, version: '1', supportedCategories: [] }])
  let answer = () => {}
  const enable = vi.spyOn(qbitClient, 'enableSearchPlugin').mockReturnValue(new Promise<void>(resolve => { answer = resolve }))
  render(<QueryClientProvider client={new QueryClient()}><SearchPluginsDialog open onOpenChange={() => {}} /></QueryClientProvider>)
  const box = await screen.findByRole('checkbox', { name: 'Enable A' })
  box.focus()
  await userEvent.keyboard(' ')
  await waitFor(() => expect(enable).toHaveBeenCalledOnce())
  await userEvent.keyboard(' ')
  expect(enable).toHaveBeenCalledOnce()
  expect(box).toBeEnabled()
  answer()
})

it('lists the plugins by name, as qBittorrent has them in no order', async () => {
  const plugin = (name: string, fullName: string) => ({ name, fullName, enabled: true, version: '1', supportedCategories: [] })
  vi.spyOn(qbitClient, 'searchPlugins').mockResolvedValue([plugin('x', 'Zoo'), plugin('y', 'archive'), plugin('z', 'Movies')])
  render(<QueryClientProvider client={new QueryClient()}><SearchPluginsDialog open onOpenChange={() => {}} /></QueryClientProvider>)
  await screen.findByRole('checkbox', { name: 'Enable Zoo' })
  expect(screen.getAllByRole('checkbox', { name: /^Enable / }).map(box => box.getAttribute('aria-label'))).toEqual(['Enable archive', 'Enable Movies', 'Enable Zoo'])
})
