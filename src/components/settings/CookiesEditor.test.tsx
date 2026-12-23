// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Toaster } from '@/components/ui/sonner'
import { qbitClient } from '@/lib/api'
import { forgetPages } from '@/hooks/useRemembered'
import { CookiesEditor } from './CustomFields'

afterEach(() => forgetPages())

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

it('keeps a cookie typed while the ones before it are saved', async () => {
  let stored: Awaited<ReturnType<typeof qbitClient.getCookies>> = []
  let answer = () => {}
  vi.spyOn(qbitClient, 'getCookies').mockImplementation(async () => stored)
  const setCookies = vi.spyOn(qbitClient, 'setCookies').mockReset().mockImplementation(cookies => new Promise(resolve => {
    answer = () => { stored = cookies.map(cookie => ({ ...cookie })); resolve(undefined) }
  }))
  render(<QueryClientProvider client={new QueryClient()}><CookiesEditor /></QueryClientProvider>)
  const add = (name: string) => {
    fireEvent.click(screen.getByRole('button', { name: 'Add cookie' }))
    fireEvent.change(screen.getAllByLabelText('Cookie domain').at(-1)!, { target: { value: 'a.test' } })
    fireEvent.change(screen.getAllByLabelText('Cookie name').at(-1)!, { target: { value: name } })
  }
  await screen.findByRole('button', { name: 'Add cookie' })
  add('one')
  fireEvent.click(screen.getByRole('button', { name: 'Save cookies' }))
  await waitFor(() => expect(setCookies).toHaveBeenCalledTimes(1))
  add('two')
  // The one just sent gets another name, so its old one goes with the next save.
  fireEvent.change(screen.getAllByLabelText('Cookie name')[0], { target: { value: 'first' } })
  answer()
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save cookies' })).toBeEnabled())
  expect(screen.getAllByLabelText('Cookie name').map(field => (field as HTMLInputElement).value)).toEqual(['first', 'two'])
  fireEvent.click(screen.getByRole('button', { name: 'Save cookies' }))
  await waitFor(() => expect(setCookies).toHaveBeenCalledTimes(2))
  expect(setCookies.mock.calls[1][0].map(cookie => cookie.name).sort()).toEqual(['first', 'two'])
})

it('shows no date for a cookie of this session, and an emptied date makes one', async () => {
  const cookie = { name: 'a', domain: 'a.test', path: '/', value: '1' }
  vi.spyOn(qbitClient, 'getCookies').mockResolvedValue([{ ...cookie, expirationDate: -1 }, { ...cookie, name: 'b', expirationDate: 2_000_000_000 }])
  const setCookies = vi.spyOn(qbitClient, 'setCookies').mockResolvedValue(undefined)
  render(<QueryClientProvider client={new QueryClient()}><CookiesEditor /></QueryClientProvider>)
  const [session, dated] = await screen.findAllByLabelText('Cookie expiry date')
  expect(session).toHaveValue('')
  expect(dated).toHaveValue('2033-05-18')
  fireEvent.change(dated, { target: { value: '' } })
  expect(dated).toHaveValue('')
  fireEvent.click(screen.getByRole('button', { name: 'Save cookies' }))
  await waitFor(() => expect(setCookies).toHaveBeenLastCalledWith([expect.objectContaining({ name: 'a', expirationDate: -1 }), expect.objectContaining({ name: 'b', expirationDate: -1 })]))
})

it('keeps the date while its year is typed', async () => {
  vi.spyOn(qbitClient, 'getCookies').mockResolvedValue([])
  render(<QueryClientProvider client={new QueryClient()}><CookiesEditor /></QueryClientProvider>)
  fireEvent.click(await screen.findByRole('button', { name: 'Add cookie' }))
  // Browsers report the year 0002 after its first digit.
  fireEvent.change(screen.getByLabelText('Cookie expiry date'), { target: { value: '0002-12-24' } })
  expect(screen.getByLabelText('Cookie expiry date')).toHaveValue('0002-12-24')
})

it('keeps an unsaved cookie while another section shows, until it is saved', async () => {
  vi.spyOn(qbitClient, 'getCookies').mockResolvedValue([])
  const setCookies = vi.spyOn(qbitClient, 'setCookies').mockResolvedValue(undefined)
  setCookies.mockClear()
  const show = () => render(<QueryClientProvider client={new QueryClient()}><CookiesEditor /></QueryClientProvider>)
  const first = show()
  fireEvent.click(await screen.findByRole('button', { name: 'Add cookie' }))
  fireEvent.change(screen.getByLabelText('Cookie name'), { target: { value: 'session' } })
  fireEvent.change(screen.getByLabelText('Cookie domain'), { target: { value: 'a.test' } })
  first.unmount()
  const second = show()
  expect(await screen.findByLabelText('Cookie name')).toHaveValue('session')
  fireEvent.click(screen.getByRole('button', { name: 'Save cookies' }))
  await waitFor(() => expect(setCookies).toHaveBeenCalledOnce())
  await waitFor(() => expect(screen.queryByLabelText('Cookie name')).toBeNull())
  second.unmount()
  show()
  expect(await screen.findByText('No cookies')).toBeInTheDocument()
})

it('keeps what was typed while cookies were saved, also when the section was left before the answer', async () => {
  vi.spyOn(qbitClient, 'getCookies').mockResolvedValue([])
  let answer = () => {}
  const setCookies = vi.spyOn(qbitClient, 'setCookies').mockImplementation(() => new Promise<void>(resolve => { answer = resolve }))
  setCookies.mockClear()
  const show = () => render(<QueryClientProvider client={new QueryClient()}><CookiesEditor /></QueryClientProvider>)
  const first = show()
  fireEvent.click(await screen.findByRole('button', { name: 'Add cookie' }))
  fireEvent.change(screen.getByLabelText('Cookie name'), { target: { value: 'one' } })
  fireEvent.change(screen.getByLabelText('Cookie domain'), { target: { value: 'a.test ' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save cookies' }))
  await waitFor(() => expect(setCookies).toHaveBeenCalledWith([expect.objectContaining({ domain: 'a.test' })]))
  fireEvent.change(screen.getByLabelText('Cookie name'), { target: { value: 'two' } })
  first.unmount()
  await act(async () => { answer(); await new Promise(resolve => setTimeout(resolve, 20)) })
  show()
  expect(await screen.findByLabelText('Cookie name')).toHaveValue('two')
})
