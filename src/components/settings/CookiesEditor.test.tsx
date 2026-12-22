// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { Toaster } from '@/components/ui/sonner'
import { qbitClient } from '@/lib/api'
import { CookiesEditor } from './CustomFields'

it('says when the cookies can\'t be loaded, rather than loading forever', async () => {
  vi.spyOn(qbitClient, 'getCookies').mockRejectedValue(new Error('gone'))
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><CookiesEditor /></QueryClientProvider>)
  expect(await screen.findByText('Couldn\'t load cookies')).toBeInTheDocument()
})

it('asks for a missing domain instead of dropping the cookie and saying it was saved', async () => {
  vi.spyOn(qbitClient, 'getCookies').mockResolvedValue([])
  const setCookies = vi.spyOn(qbitClient, 'setCookies').mockResolvedValue(undefined)
  render(<QueryClientProvider client={new QueryClient()}><CookiesEditor /><Toaster /></QueryClientProvider>)
  fireEvent.click(await screen.findByRole('button', { name: 'Add cookie' }))
  fireEvent.change(screen.getByLabelText('Cookie name'), { target: { value: 'session' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save cookies' }))
  expect(await screen.findByText('Cookie domain')).toBeInTheDocument()
  expect(setCookies).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Cookie domain'), { target: { value: 'a.test' } })
  // A row left empty is no reason to stop.
  fireEvent.click(screen.getByRole('button', { name: 'Add cookie' }))
  fireEvent.click(screen.getByRole('button', { name: 'Save cookies' }))
  await waitFor(() => expect(setCookies).toHaveBeenCalledWith([expect.objectContaining({ name: 'session', domain: 'a.test' })]))
})

// qBittorrent takes cookies from the sites it downloads from, also while this page is open.
it('keeps cookies qBittorrent got since the page read them', async () => {
  const cookie = (name: string, value: string) => ({ domain: 'a.test', path: '/', name, value, expirationDate: 1 })
  let stored = [cookie('one', '1'), cookie('two', '1'), cookie('gone', '1')]
  vi.spyOn(qbitClient, 'getCookies').mockImplementation(async () => stored)
  const setCookies = vi.spyOn(qbitClient, 'setCookies').mockReset().mockResolvedValue(undefined)
  render(<QueryClientProvider client={new QueryClient()}><CookiesEditor /></QueryClientProvider>)
  fireEvent.change((await screen.findAllByLabelText('Cookie value'))[0], { target: { value: 'mine' } })
  fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[2])
  stored = [cookie('one', '1'), cookie('two', '2'), cookie('gone', '2'), cookie('new', '1')]
  fireEvent.click(screen.getByRole('button', { name: 'Save cookies' }))
  await waitFor(() => expect(setCookies).toHaveBeenCalled())
  const sent = Object.fromEntries(setCookies.mock.calls[0][0].map(({ name, value }) => [name, value]))
  expect(sent).toEqual({ one: 'mine', two: '2', new: '1' })
})
