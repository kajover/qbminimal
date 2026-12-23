// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Toaster } from '@/components/ui/sonner'
import { setCatalogForTests } from '@/i18n'
import { sendToAdd } from '@/lib/incoming'
import { AddTorrentDialog, AddTorrentView } from './AddTorrentView'

afterEach(() => vi.unstubAllGlobals())

it.each([
  ['iPhone', 'iPhone', 5, null],
  ['Macintosh', 'MacIntel', 5, null],
  ['Macintosh', 'MacIntel', 0, '.torrent,application/x-bittorrent'],
] as const)('sets the picker filter for %s (%s) with %i touch points', (userAgent, platform, maxTouchPoints, accept) => {
  vi.stubGlobal('navigator', { userAgent, platform, maxTouchPoints })
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } })
  render(<QueryClientProvider client={client}><AddTorrentDialog open onOpenChange={() => {}} /></QueryClientProvider>)
  expect(screen.getByLabelText('Torrent files').getAttribute('accept')).toBe(accept)
})

it('keeps a typed new name in sight when a second link is added, so it can be taken out', () => {
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } })
  render(<QueryClientProvider client={client}><AddTorrentDialog open onOpenChange={() => {}} /></QueryClientProvider>)
  if (!screen.queryByLabelText(/^Rename torrent/)) fireEvent.click(screen.getByText('More options'))
  const links = screen.getByRole('textbox', { name: /links/ })
  fireEvent.change(links, { target: { value: 'https://a.test/1.torrent' } })
  fireEvent.change(screen.getByLabelText(/^Rename torrent/), { target: { value: 'New' } })
  fireEvent.change(links, { target: { value: 'https://a.test/1.torrent\nhttps://a.test/2.torrent' } })
  expect(screen.getByLabelText(/^Rename torrent/)).toHaveValue('New')
  fireEvent.change(screen.getByLabelText(/^Rename torrent/), { target: { value: '' } })
  expect(screen.queryByLabelText(/^Rename torrent/)).toBeNull()
})

it('lists the categories in the sidebar\'s order', () => {
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } })
  client.setQueryData(['categories'], { Movies: { name: 'Movies' }, anime: { name: 'anime' }, TV: { name: 'TV' } })
  render(<QueryClientProvider client={client}><AddTorrentDialog open onOpenChange={() => {}} /></QueryClientProvider>)
  if (!screen.queryByLabelText('Category')) fireEvent.click(screen.getByText('More options'))
  expect([...screen.getByLabelText<HTMLSelectElement>('Category').options].map(option => option.value)).toEqual(['', 'anime', 'Movies', 'TV'])
})

describe('with qBittorrent 5.2', () => {
  const answer = (body: unknown, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
  const open = (routes: Record<string, () => Response>) => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const path = String(url).replace('api/v2/', '').split('?')[0]
      return routes[path]?.() ?? answer([])
    }))
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    client.setQueryData(['app', 'webApiVersion'], '2.15.0')
    client.setQueryData(['torrents', 'maindata'], { rid: 1, trackers: {}, serverState: {}, torrents: { abc: { hash: 'abc', name: 'Ubuntu' }, def: { hash: 'def', name: 'Debian' } } })
    render(<QueryClientProvider client={client}><AddTorrentDialog open onOpenChange={() => {}} /><Toaster /></QueryClientProvider>)
  }
  const choose = (...names: string[]) => fireEvent.change(screen.getByLabelText('Torrent files'), { target: { files: names.map(name => new File(['d'], name)) } })

  it('names the torrents already in the list when several files are refused', async () => {
    open({ 'torrents/add': () => answer('Conflict', 409), 'torrents/parseMetadata': () => answer([{ hash: 'abc' }, { hash: 'def' }]) })
    choose('a.torrent', 'b.torrent')
    fireEvent.click(screen.getByRole('button', { name: /^Add/ }))
    expect(await screen.findByText('Already in your list')).toBeInTheDocument()
    expect(screen.getByText('Ubuntu, Debian')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear links and files' }))
  })

  it.each([[true, 1], [false, 0]])('sends a link of a torrent in the list only to merge its trackers (%s)', async (merge_trackers, times) => {
    const hash = 'a'.repeat(40)
    const add = vi.fn(() => answer('Conflict', 409))
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (String(url).includes('torrents/add') ? add() : String(url).includes('app/preferences') ? answer({ merge_trackers }) : answer([]))))
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    client.setQueryData(['preferences'], { merge_trackers })
    client.setQueryData(['torrents', 'maindata'], { rid: 1, trackers: {}, serverState: {}, torrents: { [hash]: { hash, name: 'Ubuntu' } } })
    render(<QueryClientProvider client={client}><AddTorrentDialog open onOpenChange={() => {}} /><Toaster /></QueryClientProvider>)
    fireEvent.change(screen.getByRole('textbox', { name: /links/ }), { target: { value: `magnet:?xt=urn:btih:${hash}&tr=http://new.test/a` } })
    fireEvent.click(screen.getByRole('button', { name: /^Add torrent/ }))
    expect((await screen.findAllByText('Already in your list')).length).toBeGreaterThan(0)
    expect(add).toHaveBeenCalledTimes(times)
    fireEvent.click(screen.getByRole('button', { name: 'Clear links and files' }))
  })

  it('sends the .torrent itself unless files were chosen, as qBittorrent may have forgotten the one it read', async () => {
    const sent: FormData[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes('torrents/parseMetadata')) return answer([{ hash: 'new', info: { name: 'New', files: [{ path: 'a', length: 1 }, { path: 'b', length: 1 }] } }])
      if (String(url).includes('torrents/add')) { sent.push(init!.body as FormData); return answer('Conflict', 409) }
      return answer([])
    }))
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    client.setQueryData(['app', 'webApiVersion'], '2.15.0')
    render(<QueryClientProvider client={client}><AddTorrentDialog open onOpenChange={() => {}} /><Toaster /></QueryClientProvider>)
    choose('a.torrent')
    fireEvent.click(await screen.findByText(/ selected$/, undefined, { timeout: 3000 }))
    const file = await screen.findByRole('checkbox', { name: 'Download b' })
    fireEvent.click(screen.getByRole('button', { name: /^Add torrent/ }))
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0].getAll('torrents')).toHaveLength(1)
    expect(sent[0].get('urls')).toBeFalsy()
    fireEvent.click(file)
    await waitFor(() => expect(screen.getByRole('button', { name: /^Add torrent/ })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: /^Add torrent/ }))
    await waitFor(() => expect(sent).toHaveLength(2))
    expect(sent[1].get('urls')).toBe('new')
    fireEvent.click(screen.getByRole('button', { name: 'Clear links and files' }))
  })

  it('leaves out the files qBittorrent leaves out by name, unless they are ticked', async () => {
    const sent: FormData[] = []
    const link = 'https://a.test/get%20it?key=a%26b'
    const asked: (string | null)[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes('torrents/fetchMetadata')) {
        asked.push(new URLSearchParams(String(init!.body)).get('source'))
        return answer({ hash: 'new', info: { name: 'New', files: [{ path: 'a', length: 1, priority: 1 }, { path: 'b.nfo', length: 1, priority: 0 }] } })
      }
      if (String(url).includes('torrents/add')) { sent.push(init!.body as FormData); return answer('Conflict', 409) }
      return answer([])
    }))
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
    client.setQueryData(['app', 'webApiVersion'], '2.16.2')
    client.setQueryData(['app', 'version'], 'v5.3.0')
    render(<QueryClientProvider client={client}><AddTorrentDialog open onOpenChange={() => {}} /><Toaster /></QueryClientProvider>)
    fireEvent.change(screen.getByRole('textbox', { name: /links/ }), { target: { value: link } })
    fireEvent.click(await screen.findByText(/ selected$/, undefined, { timeout: 3000 }))
    expect(decodeURIComponent(asked[0]!)).toBe(link)
    const file = await screen.findByRole('checkbox', { name: 'Download b.nfo' })
    expect(file).not.toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: /^Add torrent/ }))
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0].get('filePriorities')).toBeNull()
    fireEvent.click(file)
    await waitFor(() => expect(screen.getByRole('button', { name: /^Add torrent/ })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: /^Add torrent/ }))
    await waitFor(() => expect(sent).toHaveLength(2))
    expect(sent[1].get('filePriorities')).toBe('1,1')
    expect(sent[1].get('urls')).toBe(link)
    fireEvent.click(screen.getByRole('button', { name: 'Clear links and files' }))
  })

  it('takes an added link out of the form when it was closed and opened again meanwhile', async () => {
    let finish = (_: Response) => {}
    vi.stubGlobal('fetch', vi.fn((url: string) => (String(url).includes('torrents/add') ? new Promise<Response>(resolve => { finish = resolve }) : Promise.resolve(answer([])))))
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const dialog = (shown: boolean) => <QueryClientProvider client={client}><AddTorrentDialog open={shown} onOpenChange={() => {}} /><Toaster /></QueryClientProvider>
    const { rerender } = render(dialog(true))
    const links = () => screen.getByRole('textbox', { name: /links/ })
    fireEvent.change(links(), { target: { value: 'https://a.test/again.torrent' } })
    fireEvent.click(screen.getByRole('button', { name: /^Add torrent/ }))
    rerender(dialog(false))
    rerender(dialog(true))
    expect(links()).toHaveValue('https://a.test/again.torrent')
    fireEvent.change(links(), { target: { value: 'https://a.test/again.torrent\nhttps://a.test/other.torrent' } })
    finish(answer({ success_count: 1, failure_count: 0, pending_count: 0 }))
    await waitFor(() => expect(links()).toHaveValue('https://a.test/other.torrent'))
    fireEvent.click(screen.getByRole('button', { name: 'Clear links and files' }))
  })

  it('adds with Ctrl and Enter on the page too, once while qBittorrent answers, and keeps a link typed meanwhile', async () => {
    let finish = (_: Response) => {}
    const add = vi.fn(() => new Promise<Response>(resolve => { finish = resolve }))
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (String(url).includes('torrents/add') ? add() : answer([]))))
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><AddTorrentView /></QueryClientProvider>)
    const links = screen.getByRole('textbox', { name: /links/ })
    fireEvent.change(links, { target: { value: 'https://a.test/1.torrent' } })
    if (!screen.queryByLabelText(/^Rename torrent/)) fireEvent.click(screen.getByText('More options'))
    fireEvent.change(screen.getByLabelText(/^Rename torrent/), { target: { value: 'New' } })
    fireEvent.keyDown(links, { key: 'Enter', ctrlKey: true })
    await waitFor(() => expect(add).toHaveBeenCalledTimes(1))
    fireEvent.keyDown(links, { key: 'Enter', ctrlKey: true })
    fireEvent.change(links, { target: { value: 'https://a.test/1.torrent\nhttps://a.test/2.torrent' } })
    finish(answer('Ok.'))
    await waitFor(() => expect(links).toHaveValue('https://a.test/2.torrent'))
    expect(screen.getByLabelText(/^Rename torrent/)).toHaveValue('')
    expect(add).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Clear links and files' }))
  })

  it('says which version the file list needs when qBittorrent has none', async () => {
    open({ 'torrents/parseMetadata': () => answer('Not Found', 404) })
    choose('a.torrent')
    expect(await screen.findByText('This needs qBittorrent 5.2 or newer.', undefined, { timeout: 3000 })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear links and files' }))
  })

  it('shows its choices in the chosen language', () => {
    setCatalogForTests({ Start: 'Starten', "Don't start": 'Nicht starten', 'More options': 'Mehr' })
    try {
      open({})
      if (!screen.queryByText('Nicht starten')) fireEvent.click(screen.getByText('Mehr'))
      expect(screen.getByText('Starten')).toBeInTheDocument()
      expect(screen.getByText('Nicht starten')).toBeInTheDocument()
    } finally {
      setCatalogForTests({}, 'en')
    }
  })
})

it('turns the folder fields off under automatic management', () => {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { enabled: false } } })}><AddTorrentDialog open onOpenChange={() => {}} /></QueryClientProvider>)
  if (!screen.queryByLabelText('Automatic management')) fireEvent.click(screen.getByRole('button', { name: 'More options' }))
  fireEvent.change(screen.getByLabelText('Save path (blank = default)'), { target: { value: '/films' } })
  fireEvent.change(screen.getByLabelText('Automatic management'), { target: { value: 'true' } })
  expect(screen.getByLabelText('Save path (blank = default)')).toBeDisabled()
  expect(screen.getByLabelText('Save path (blank = default)')).toHaveValue('')
  expect(screen.getByLabelText('Separate folder for incomplete files')).toBeDisabled()
  // Turned off again, what was typed is back.
  fireEvent.change(screen.getByLabelText('Automatic management'), { target: { value: 'false' } })
  expect(screen.getByLabelText('Save path (blank = default)')).toHaveValue('/films')
})

it('turns the incomplete folder off where automatic management is qBittorrent\'s default, until a folder is given', () => {
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } })
  client.setQueryData(['preferences'], { auto_tmm_enabled: true, save_path: '/downloads' })
  render(<QueryClientProvider client={client}><AddTorrentDialog open onOpenChange={() => {}} /></QueryClientProvider>)
  if (!screen.queryByLabelText('Automatic management')) fireEvent.click(screen.getByRole('button', { name: 'More options' }))
  fireEvent.change(screen.getByLabelText('Automatic management'), { target: { value: '' } })
  fireEvent.change(screen.getByLabelText('Save path (blank = default)'), { target: { value: '' } })
  expect(screen.getByLabelText('Separate folder for incomplete files')).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Save path (blank = default)'), { target: { value: '/films' } })
  expect(screen.getByLabelText('Separate folder for incomplete files')).toBeEnabled()
})

it('shows a dropped file in its form, also when Create a torrent was open', () => {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { enabled: false } } })}><AddTorrentView /></QueryClientProvider>)
  fireEvent.click(screen.getByRole('button', { name: 'Create a torrent' }))
  expect(screen.queryByText('dropped.torrent')).toBeNull()
  act(() => sendToAdd({ files: [new File(['d'], 'dropped.torrent')] }))
  expect(screen.getByText('dropped.torrent')).toBeInTheDocument()
})

it('keeps two files of the same name and size, but the same file only once', () => {
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } })
  render(<QueryClientProvider client={client}><AddTorrentDialog open onOpenChange={() => {}} /></QueryClientProvider>)
  const pick = (content: string, lastModified: number) => fireEvent.change(screen.getByLabelText('Torrent files'), { target: { files: [new File([content], 'twin.torrent', { lastModified })] } })
  pick('a', 1)
  pick('b', 2)
  pick('a', 1)
  expect(screen.getAllByText('twin.torrent')).toHaveLength(2)
})
