// @vitest-environment jsdom
import { act, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Torrent } from '@/types'
import { WIDE } from '@/lib/pageScroll'

const torrent = (hash: string, name: string): Partial<Torrent> => ({
  hash, name, state: 'uploading', progress: 1, size: 1000, total_size: 1000, amount_left: 0, completed: 1000,
  dlspeed: 0, upspeed: 0, uploaded: 0, ratio: 1, eta: 8640000, num_seeds: 1, num_complete: 1, num_leechs: 0, num_incomplete: 0,
  category: '', tags: '', tracker: '', trackers_count: 0, magnet_uri: '', force_start: false, auto_tmm: false, priority: 0,
  // Older down the alphabet, so the default order, newest first, is alphabetical.
  added_on: 1000 - name.charCodeAt(0), completion_on: 2, save_path: '/data',
})

const api = vi.hoisted(() => ({
  getMainData: async () => ({
    rid: 1,
    full_update: true,
    torrents: Object.fromEntries(['alpha', 'bravo', 'charlie', 'delta'].map((name, i) => [`h${i}`, { ...torrent(`h${i}`, name), ...(name === 'delta' && { state: 'stoppedUP' }) }])),
    server_state: { dl_info_speed: 0, up_info_speed: 0 },
  }),
  getCategories: async () => ({}),
  getTags: async () => [],
  getWebApiVersion: async () => '2.11.3',
  deleteTorrents: vi.fn(async () => undefined),
  pauseTorrents: vi.fn(async () => undefined),
  resumeTorrents: vi.fn(async () => undefined),
  reannounceTorrents: vi.fn(async () => undefined),
}))

// Anything else the page asks for answers with an empty list.
vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>()
  return { ...actual, qbitClient: new Proxy(api, { get: (target, key) => (key in target ? target[key as keyof typeof target] : async () => []) }) }
})

const { TorrentsView } = await import('./TorrentsView')

function renderView() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><TorrentsView /></QueryClientProvider>)
  return screen.findByText('alpha')
}

const row = (name: string) => within(screen.getAllByRole('grid').at(-1)!).getByText(name).closest('tr') as HTMLElement
const selectedNames = () => screen.queryAllByRole('row').filter(r => r.getAttribute('aria-selected') === 'true').map(r => within(r).getAllByRole('cell')[2].textContent)

describe('the torrent list', () => {
  beforeEach(() => {
    api.deleteTorrents.mockClear()
    api.pauseTorrents.mockClear()
    api.resumeTorrents.mockClear()
    api.reannounceTorrents.mockClear()
  })

  it('is one stop for Tab with its tick box, not one for every row', async () => {
    await renderView()
    await userEvent.click(row('bravo'))
    const boxes = screen.getAllByRole('checkbox', { name: /^Select (alpha|bravo|charlie|delta)$/ })
    expect(boxes.map(box => box.tabIndex)).toEqual([-1, 0, -1, -1])
  })

  it('selects a clicked row and opens its details', async () => {
    await renderView()
    await userEvent.click(row('bravo'))
    expect(selectedNames()).toEqual(['bravo'])
    expect(screen.getByRole('toolbar', { name: 'Selected torrents' })).toHaveTextContent(/1\/\d+ selected/)
    expect(await screen.findByRole('region', { name: 'Torrent details' })).toHaveTextContent('bravo')
  })

  it('clears a partial selection from the title checkbox first, then selects all', async () => {
    await renderView()
    await userEvent.click(row('bravo'))
    // Its name says what a click does: clear the selection, then select all.
    const all = screen.getByRole('checkbox', { name: 'Clear selection' })
    expect(all).toHaveAttribute('data-state', 'indeterminate')
    await userEvent.click(all)
    expect(selectedNames()).toEqual([])
    expect(all).toHaveAccessibleName('Select all')
    await userEvent.click(all)
    expect(selectedNames()).toEqual(['alpha', 'bravo', 'charlie', 'delta'])
  })

  it('adds with Ctrl, selects ranges with Shift, and closes on a second click', async () => {
    await renderView()
    const user = userEvent.setup()
    await user.click(row('alpha'))
    await user.keyboard('{Shift>}')
    await user.click(row('charlie'))
    await user.keyboard('{/Shift}')
    expect(selectedNames()).toEqual(['alpha', 'bravo', 'charlie'])
    await user.keyboard('{Control>}')
    await user.click(row('bravo'))
    await user.keyboard('{/Control}')
    expect(selectedNames()).toEqual(['alpha', 'charlie'])

    await user.click(row('delta'))
    expect(selectedNames()).toEqual(['delta'])
    await user.click(row('delta'))
    expect(selectedNames()).toEqual([])
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Torrent details' })).toBeNull())
  })

  it('moves with the arrow keys and clears with Escape', async () => {
    await renderView()
    const user = userEvent.setup()
    await user.click(row('alpha'))
    await user.keyboard('{ArrowDown}{ArrowDown}')
    expect(selectedNames()).toEqual(['charlie'])
    expect(row('charlie')).toHaveFocus()
    await user.keyboard('{Shift>}{ArrowUp}{/Shift}')
    expect(selectedNames()).toEqual(['bravo', 'charlie'])
    await user.keyboard('{Escape}{Escape}')
    expect(selectedNames()).toEqual([])
  })

  it('starts a Shift range at the row the keyboard is on when nothing is selected', async () => {
    await renderView()
    const user = userEvent.setup()
    row('alpha').focus()
    await user.keyboard('{Shift>}{ArrowDown}{/Shift}')
    expect(selectedNames()).toEqual(['alpha', 'bravo'])
  })

  it('unselects all with Ctrl+Shift+A and swaps the selection with Ctrl+I', async () => {
    await renderView()
    const user = userEvent.setup()
    await user.click(row('alpha'))
    await user.keyboard('{Control>}i{/Control}')
    expect(selectedNames()).toEqual(['bravo', 'charlie', 'delta'])
    await user.keyboard('{Control>}{Shift>}a{/Shift}{/Control}')
    expect(selectedNames()).toEqual([])
  })

  it('runs the bar actions by Alt and their letters with torrents selected, never by a letter alone', async () => {
    await renderView()
    const user = userEvent.setup()
    await user.keyboard('{Alt>}a{/Alt}')
    expect(api.reannounceTorrents).not.toHaveBeenCalled()
    await user.click(row('bravo'))
    await user.keyboard('a')
    expect(api.reannounceTorrents).not.toHaveBeenCalled()
    await user.keyboard('{Alt>}a{/Alt}')
    expect(api.reannounceTorrents).toHaveBeenCalledWith(['h1'])
    await user.keyboard('{Alt>}c{/Alt}')
    expect(await screen.findByRole('dialog', { name: 'Set category' })).toBeInTheDocument()
  })

  it('starts with Alt+S, stops with Alt+P, and opens Add with N only', async () => {
    await renderView()
    const user = userEvent.setup()
    await user.click(row('bravo'))
    await user.keyboard('{Control>}s{/Control}')
    expect(api.resumeTorrents).not.toHaveBeenCalled()
    // It runs already, so there is nothing to start.
    await user.keyboard('{Alt>}s{/Alt}')
    expect(api.resumeTorrents).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Start' })).toHaveAttribute('aria-disabled', 'true')
    await user.keyboard('{Alt>}p{/Alt}')
    expect(api.pauseTorrents).toHaveBeenCalledWith(['h1'])
    await user.click(row('delta'))
    await user.keyboard('{Alt>}s{/Alt}')
    expect(api.resumeTorrents).toHaveBeenCalledWith(['h3'])
    await user.keyboard('{Control>}o{/Control}')
    expect(screen.queryByRole('dialog')).toBeNull()
    await user.keyboard('n')
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })

  it('searches from the bar in the header, and Esc empties it', async () => {
    await renderView()
    const user = userEvent.setup()
    const search = screen.getByRole('searchbox', { name: 'Search' })
    await user.type(search, 'brav')
    // Enter searches at once, without the pause typing waits for.
    expect(row('alpha')).toBeTruthy()
    await user.keyboard('{Enter}')
    expect(within(screen.getAllByRole('grid').at(-1)!).queryByText('alpha')).toBeNull()
    expect(row('bravo')).toBeTruthy()
    expect(screen.queryByRole('complementary', { name: 'Filters' })).toBeNull()
    // A search isn't a filter, so the filter button shows none.
    expect(screen.getByRole('button', { name: 'Search and filter' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(search).toHaveValue('')
    expect(row('alpha')).toBeTruthy()
  })

  it('searches by itself after a pause in typing, with wildcards', async () => {
    await renderView()
    const user = userEvent.setup()
    await user.type(screen.getByRole('searchbox', { name: 'Search' }), '*l?a')
    await waitFor(() => expect(within(screen.getAllByRole('grid').at(-1)!).queryByText('bravo')).toBeNull())
    expect(row('delta')).toBeTruthy()
    expect(within(screen.getAllByRole('grid').at(-1)!).queryByText('alpha')).toBeNull()
  })

  it('on a wide screen a tap selects the row and opens its details, as a click does', async () => {
    await renderView()
    const touch = { pointerType: 'touch', clientX: 10, clientY: 10 }
    fireEvent.pointerDown(row('bravo'), touch)
    fireEvent.pointerUp(row('bravo'), touch)
    fireEvent.click(row('bravo'))
    expect(selectedNames()).toEqual(['bravo'])
    fireEvent.pointerDown(row('delta'), touch)
    fireEvent.pointerUp(row('delta'), touch)
    fireEvent.click(row('delta'))
    expect(selectedNames()).toEqual(['delta'])
  })

  it('on a phone starts selecting on a long press and toggles with taps after that', async () => {
    // Below the wide layout.
    const wide = window.matchMedia
    const narrow = vi.spyOn(window, 'matchMedia').mockImplementation(query => ({ ...wide(query), matches: wide(query).matches && query !== WIDE }))
    await renderView()
    const touch = { pointerType: 'touch', clientX: 10, clientY: 10 }
    fireEvent.pointerDown(row('bravo'), touch)
    await act(() => new Promise(resolve => setTimeout(resolve, 600)))
    fireEvent.pointerUp(row('bravo'), touch)
    fireEvent.click(row('bravo'))
    expect(selectedNames()).toEqual(['bravo'])

    fireEvent.pointerDown(row('delta'), touch)
    fireEvent.pointerUp(row('delta'), touch)
    fireEvent.click(row('delta'))
    expect(selectedNames()).toEqual(['bravo', 'delta'])
    expect(screen.queryByRole('region', { name: 'Torrent details' })).toBeNull()
    narrow.mockRestore()
  })

  it('deletes with files when ticked, and the lock remembers it for next time', async () => {
    await renderView()
    const user = userEvent.setup()
    await user.click(row('alpha'))
    await user.keyboard('{Alt>}d{/Alt}')
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('checkbox', { name: 'Also delete the downloaded files' }))
    await user.click(within(dialog).getByRole('button', { name: 'Remember this choice' }))
    await user.click(within(dialog).getByRole('button', { name: 'Delete with files' }))
    expect(api.deleteTorrents).toHaveBeenCalledWith(['h0'], true)

    await user.click(row('bravo'))
    await user.keyboard('{Delete}')
    expect(await screen.findByRole('checkbox', { name: 'Also delete the downloaded files' })).toBeChecked()
  })

  it('acts on the selection from the right-click menu', async () => {
    await renderView()
    const user = userEvent.setup()
    await user.click(row('alpha'))
    await user.keyboard('{Control>}')
    await user.click(row('charlie'))
    await user.keyboard('{/Control}')
    fireEvent.contextMenu(row('charlie'))
    const menu = await screen.findByRole('menu')
    expect(within(menu).getByText('2 torrents')).toBeTruthy()
    await user.click(within(menu).getByRole('menuitem', { name: 'Stop' }))
    expect(api.pauseTorrents).toHaveBeenCalledWith(['h0', 'h2'])
  })

  it('Esc closes an open menu or popup first, keeping the selection and the details', async () => {
    await renderView()
    const user = userEvent.setup()
    await user.click(row('alpha'))
    await screen.findByRole('region', { name: 'Torrent details' })
    fireEvent.contextMenu(row('alpha'))
    await screen.findByRole('menu')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(selectedNames()).toEqual(['alpha'])
    expect(screen.queryByRole('region', { name: 'Torrent details' })).not.toBeNull()
    // In a browser the menu can be gone before the list hears the key, which says it was used.
    const used = createEvent.keyDown(document.body, { key: 'Escape' })
    used.preventDefault()
    fireEvent(document.body, used)
    expect(selectedNames()).toEqual(['alpha'])
    expect(screen.queryByRole('region', { name: 'Torrent details' })).not.toBeNull()
    await user.click(screen.getByRole('button', { name: 'Filter Size' }))
    await screen.findByRole('dialog')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(selectedNames()).toEqual(['alpha'])
    expect(screen.queryByRole('region', { name: 'Torrent details' })).not.toBeNull()
  })

  it('has no filter button in the queue column', async () => {
    await renderView()
    expect(screen.getAllByRole('button', { name: /^Filter / }).length).toBeGreaterThan(3)
    expect(screen.queryByRole('button', { name: 'Filter Queue' })).toBeNull()
  })

  it('tells screen readers how many match after a quick search', async () => {
    await renderView()
    const region = () => screen.getAllByRole('status').map(element => element.textContent).join()
    fireEvent.change(document.getElementById('torrent-search')!, { target: { value: 'alpha' } })
    await waitFor(() => expect(region()).toContain('1 torrent'), { timeout: 3000 })
  })

  it('shows the shortcuts with ? while there are no torrents', async () => {
    const full = api.getMainData
    api.getMainData = async () => ({ ...await full(), torrents: {} })
    try {
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
      render(<QueryClientProvider client={client}><TorrentsView /></QueryClientProvider>)
      await screen.findByText(/No torrents yet/)
      // The button in the header and the one under the text.
      expect(screen.getAllByRole('button', { name: 'Add torrents' })).toHaveLength(2)
      // There's nothing to filter, so no sidebar.
      expect(screen.queryByRole('button', { name: /^Search and filter/ })).toBeNull()
      fireEvent.keyDown(document.body, { key: '?' })
      expect(await screen.findByRole('dialog')).toBeInTheDocument()
    } finally {
      api.getMainData = full
    }
  })
})

it('lets no dialog open again by itself after the last torrent was removed elsewhere', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><TorrentsView /></QueryClientProvider>)
  await screen.findByText('alpha')
  const key = ['torrents', 'maindata']
  const data = client.getQueryData<object>(key)!
  // Nothing asks again meanwhile, so the list is what's set here.
  await client.cancelQueries()
  await userEvent.click(row('bravo'))
  await userEvent.keyboard('{Delete}')
  await screen.findByRole('dialog', { name: /Delete/ })
  act(() => { client.setQueryData(key, { ...data, torrents: {} }) })
  await waitFor(() => expect(screen.queryByText('alpha')).toBeNull())
  act(() => { client.setQueryData(key, data) })
  await screen.findByText('alpha')
  expect(screen.queryByRole('dialog', { name: /Delete/ })).toBeNull()
})
