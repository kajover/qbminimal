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
