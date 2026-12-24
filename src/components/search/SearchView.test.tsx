// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from '@/hooks/use-toast'

const api = vi.hoisted(() => {
  const state = { status: 'Stopped', nextId: 1, searches: [] as { id: number; status: string; total: number }[] }
  const results = ['ubuntu-desktop.iso', 'ubuntu-server.iso'].map((fileName, i) => ({
    fileName, fileUrl: `https://example.org/${i}.torrent`, fileSize: 1000 * (i + 1), nbSeeders: 10 - i, nbLeechers: i,
    siteUrl: 'https://example.org', descrLink: `https://example.org/${i}`, engineName: 'demo', pubDate: 1_700_000_000,
  }))
  return {
    state,
    searchPlugins: vi.fn(async () => [{ name: 'demo', fullName: 'Demo', enabled: true, version: '1', url: '', supportedCategories: [{ id: 'movies', name: 'Movies' }] }]),
    startSearch: vi.fn(async () => {
      const id = state.nextId++
      state.searches.push({ id, status: state.status, total: results.length })
      return { id }
    }),
    stopSearch: vi.fn(async () => undefined),
    deleteSearch: vi.fn(async (id: number) => { state.searches = state.searches.filter(search => search.id !== id) }),
    getSearchStatus: vi.fn(async () => api.state.searches),
    getSearchResults: vi.fn(async () => ({ results, status: state.status })),
    downloadSearchTorrent: vi.fn(async () => undefined),
    addTorrentUrl: vi.fn(async (): Promise<unknown> => ({ pending_count: 1 })),
    getWebApiVersion: vi.fn(async () => '2.16.2'),
    getCategories: vi.fn(async () => ({ linux: { name: 'linux', savePath: '' } })),
  }
})

// Anything else the page asks for answers with an empty list.
vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>()
  return { ...actual, qbitClient: new Proxy(api, { get: (target, key) => (key in target ? target[key as keyof typeof target] : async () => []) }) }
})

const { SearchView } = await import('./SearchView')
const { forgetShownSearch } = await import('@/hooks/useSearchJob')

function renderView() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><SearchView /></QueryClientProvider>)
}

const field = () => screen.getByRole('searchbox', { name: 'Search for' })

async function search(text = 'ubuntu') {
  await userEvent.type(field(), text)
  await userEvent.click(screen.getByRole('button', { name: 'Search' }))
}

// The buttons above the results that show, in order: those in a hidden part are left out.
const toolbar = () => {
  const bar = screen.getByRole('button', { name: /^Filters/ }).parentElement!
  return within(bar).getAllByRole('button').filter(button => !button.closest('.hidden')).map(button => button.getAttribute('aria-label'))
}

describe('search', () => {
  beforeEach(() => {
    api.state.status = 'Stopped'
    api.state.nextId = 1
    api.state.searches = []
    for (const mock of [api.startSearch, api.stopSearch, api.deleteSearch]) mock.mockClear()
    forgetShownSearch()
    // The sidebar starts closed; most tests here use it.
    localStorage.setItem('qbminimal.searchSidebar', 'open')
  })

  it('shows name, size, seeds, leeches and plugin, with Published hidden and no Source', async () => {
    renderView()
    await search()
    await screen.findAllByText('ubuntu-desktop.iso')
    const titles = within(screen.getAllByRole('table')[0]).getAllByRole('columnheader').map(th => th.textContent?.trim())
    expect(titles).toEqual(['', 'Name', 'Size', 'Seeds', 'Leeches', 'Plugin', 'Actions'])
  })

  it('searches with every enabled plugin, filters results by plugin, and searches again in a category', async () => {
    renderView()
    const sidebar = screen.getByRole('complementary', { name: 'Filters' })
    expect(within(sidebar).getByRole('button', { name: 'Manage plugins' })).toBeInTheDocument()
    await search()
    expect(api.startSearch).toHaveBeenCalledWith('ubuntu', 'enabled', 'all')
    await screen.findAllByText('ubuntu-desktop.iso')

    // Plugins and categories start folded.
    await userEvent.click(within(sidebar).getByRole('button', { name: /^Plugins/, expanded: false }))
    // A plugin shows how many results it found, and picking it shows only those.
    const demo = within(sidebar).getByRole('checkbox', { name: /^Demo/ })
    expect(demo).toHaveTextContent('2')
    await userEvent.click(demo)
    expect(screen.getByRole('button', { name: 'Filters (on)' })).toBeInTheDocument()
    await userEvent.click(within(sidebar).getByRole('button', { name: 'Clear the Plugins filter' }))

    // Picking a category searches again in it.
    await userEvent.click(within(sidebar).getByRole('button', { name: /^Categories/, expanded: false }))
    await userEvent.click(within(sidebar).getByRole('checkbox', { name: /Movies/ }))
    await waitFor(() => expect(api.startSearch).toHaveBeenLastCalledWith('ubuntu', 'enabled', 'movies'))
  })

  it('gives every column, the name too, a resize handle, and saves a fitted width', async () => {
    renderView()
    await search()
    await screen.findAllByText('ubuntu-desktop.iso')
    const labels = screen.getAllByRole('separator').map(handle => handle.getAttribute('aria-label'))
    expect(labels).toEqual(['Resize Name', 'Resize Size', 'Resize Seeds', 'Resize Leeches', 'Resize Plugin'])
    expect(screen.getByRole('separator', { name: 'Resize Name' })).toHaveAttribute('title', 'Drag to resize. Double-click to fit the content.')

    await userEvent.dblClick(screen.getByRole('separator', { name: 'Resize Name' }))
    expect(JSON.parse(localStorage.getItem('qbminimal.searchWidths')!)).toHaveProperty('fileName')
  })

  it('goes through the table, the compact table and cards, the button showing the one on screen', async () => {
    renderView()
    await search()
    await screen.findAllByText('ubuntu-desktop.iso')
    expect(toolbar()).toEqual(['Columns', 'Table view', 'Filters'])

    await userEvent.click(screen.getByRole('button', { name: 'Table view' }))
    expect(toolbar()).toEqual(['Columns', 'Compact view', 'Filters'])
    expect(localStorage.getItem('qbminimal.searchView')).toBe('compact')

    await userEvent.click(screen.getByRole('button', { name: 'Compact view' }))
    expect(toolbar()).toEqual(['Sort: Seeds', 'Card view', 'Filters'])
    expect(screen.getAllByRole('table')[0].closest('.hidden')).not.toBeNull()
    expect(localStorage.getItem('qbminimal.searchView')).toBe('cards')

    // Wide screens show the table by default, so going back to it keeps no choice.
    await userEvent.click(screen.getByRole('button', { name: 'Card view' }))
    expect(toolbar()).toEqual(['Columns', 'Table view', 'Filters'])
    expect(localStorage.getItem('qbminimal.searchView')).toBeNull()
  })

  it('stops a running search from the search button, without starting another', async () => {
    api.state.status = 'Running'
    renderView()
    await search()
    const stop = await within(field().closest('form')!).findByRole('button', { name: 'Stop search' })

    await userEvent.click(stop)
    // A second click right after, as when a search ends just before the click.
    await userEvent.click(screen.getByRole('button', { name: 'Search' }))

    expect(api.stopSearch).toHaveBeenCalledWith(1)
    expect(api.startSearch).toHaveBeenCalledTimes(1)
  })

  it('stops a running search from the button after its text was deleted', async () => {
    api.state.status = 'Running'
    renderView()
    await search()
    const stop = await within(field().closest('form')!).findByRole('button', { name: 'Stop search' })
    await userEvent.clear(field())
    expect(field()).toBeValid()
    await userEvent.click(stop)
    expect(api.stopSearch).toHaveBeenCalledWith(1)
  })

  it('stops a running search with Enter in the field', async () => {
    api.state.status = 'Running'
    renderView()
    await search()
    await within(field().closest('form')!).findByRole('button', { name: 'Stop search' })

    await userEvent.type(field(), '{Enter}')

    expect(api.stopSearch).toHaveBeenCalledWith(1)
    expect(api.startSearch).toHaveBeenCalledTimes(1)
  })

  it('deletes earlier searches and hides the list unless past searches are kept', async () => {
    localStorage.setItem('qbminimal.keepSearches', 'off')
    api.state.searches = [{ id: 7, status: 'Stopped', total: 3 }]
    api.state.nextId = 8
    renderView()
    await search()

    await waitFor(() => expect(api.deleteSearch).toHaveBeenCalledWith(7))
    expect(api.deleteSearch).not.toHaveBeenCalledWith(8)
    expect(screen.queryByRole('button', { name: 'Delete every search' })).toBeNull()
  })

  it('keeps earlier searches and lists them when turned on', async () => {
    localStorage.setItem('qbminimal.keepSearches', 'on')
    api.state.searches = [{ id: 7, status: 'Stopped', total: 3 }]
    api.state.nextId = 8
    renderView()
    await search()

    expect(await screen.findByRole('button', { name: 'Delete every search' })).toBeInTheDocument()
    expect(api.deleteSearch).not.toHaveBeenCalled()
  })

  it('replaces a kept search when the same one runs again, and keeps the others', async () => {
    localStorage.setItem('qbminimal.keepSearches', 'on')
    api.state.searches = [{ id: 6, status: 'Stopped', total: 3 }, { id: 7, status: 'Stopped', total: 3 }, { id: 8, status: 'Stopped', total: 3 }]
    api.state.nextId = 9
    localStorage.setItem('qbminimal.searchPatterns', JSON.stringify({
      6: { pattern: 'debian', plugins: 'enabled', category: 'all' },
      7: { pattern: 'ubuntu', plugins: 'enabled', category: 'all' },
      8: { pattern: 'ubuntu', plugins: 'enabled', category: 'movies' },
    }))
    renderView()
    await search()

    await waitFor(() => expect(api.deleteSearch).toHaveBeenCalledWith(7))
    expect(api.deleteSearch).toHaveBeenCalledTimes(1)
    expect(Object.keys(JSON.parse(localStorage.getItem('qbminimal.searchPatterns')!))).toEqual(['6', '8', '9'])
  })

  it('opens another saved search while one runs, and stops the running one from its own button', async () => {
    localStorage.setItem('qbminimal.keepSearches', 'on')
    api.state.searches = [{ id: 3, status: 'Running', total: 2 }, { id: 4, status: 'Stopped', total: 2 }]
    renderView()
    const sidebar = screen.getByRole('complementary', { name: 'Filters' })
    await userEvent.click(await within(sidebar).findByRole('button', { name: /^Search 4/ }))
    await waitFor(() => expect(api.getSearchResults).toHaveBeenCalledWith(4))
    await userEvent.click(within(sidebar).getByRole('button', { name: 'Stop search' }))
    expect(api.stopSearch).toHaveBeenCalledWith(3)
  })

  it('shows the text and category of a saved search opened, and searches for it again in another category', async () => {
    localStorage.setItem('qbminimal.keepSearches', 'on')
    localStorage.setItem('qbminimal.searchPatterns', JSON.stringify({ 3: { pattern: 'debian', plugins: 'enabled', category: 'all' } }))
    api.state.nextId = 5
    api.state.searches = [{ id: 3, status: 'Stopped', total: 2 }, { id: 4, status: 'Stopped', total: 2 }]
    renderView()
    await userEvent.type(field(), 'ubuntu')
    const sidebar = screen.getByRole('complementary', { name: 'Filters' })
    await userEvent.click(await within(sidebar).findByRole('button', { name: /^debian/ }))
    expect(field()).toHaveValue('debian')
    await userEvent.click(within(sidebar).getByRole('button', { name: /^Categories/, expanded: false }))
    await userEvent.click(within(sidebar).getByRole('checkbox', { name: /^Movies/ }))
    await waitFor(() => expect(api.startSearch).toHaveBeenCalledWith('debian', 'enabled', 'movies'))
    // One from another browser, whose text isn't known here.
    await userEvent.click(await within(sidebar).findByRole('button', { name: /^Search 4/ }))
    expect(field()).toHaveValue('')
  })

  it('lists the latest ten searches, and more on request', async () => {
    localStorage.setItem('qbminimal.keepSearches', 'on')
    api.state.searches = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, status: 'Stopped', total: 1 }))
    renderView()
    const sidebar = screen.getByRole('complementary', { name: 'Filters' })
    expect(await within(sidebar).findByText('Search 12', { selector: 'button span' })).toBeInTheDocument()
    expect(within(sidebar).getByText('Search 3', { selector: 'button span' })).toBeInTheDocument()
    expect(within(sidebar).queryByText('Search 2', { selector: 'button span' })).toBeNull()
    await userEvent.click(within(sidebar).getByRole('button', { name: /Show more/ }))
    expect(within(sidebar).getByText('Search 1', { selector: 'button span' })).toBeInTheDocument()
    expect(within(sidebar).queryByRole('button', { name: /Show more/ })).toBeNull()
  })

  it('starts with the sidebar closed, and deletes past searches when keeping them is turned off', async () => {
    localStorage.removeItem('qbminimal.searchSidebar')
    localStorage.setItem('qbminimal.keepSearches', 'on')
    api.state.searches = [{ id: 3, status: 'Stopped', total: 2 }, { id: 4, status: 'Stopped', total: 2 }]
    renderView()
    expect(screen.queryByRole('complementary', { name: 'Filters' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Filters' }))
    const sidebar = screen.getByRole('complementary', { name: 'Filters' })
    await within(sidebar).findByText('Search 4', { selector: 'button span' })
    await userEvent.click(within(sidebar).getByRole('button', { name: 'Saved search settings' }))
    await userEvent.click(await screen.findByRole('switch', { name: 'Keep past searches' }))
    await waitFor(() => expect(api.deleteSearch).toHaveBeenCalledTimes(2))
    expect(localStorage.getItem('qbminimal.keepSearches')).toBeNull()
  })

  it('keeps showing a search that could not be deleted', async () => {
    localStorage.setItem('qbminimal.keepSearches', 'on')
    api.state.searches = [{ id: 3, status: 'Stopped', total: 2 }]
    renderView()
    const sidebar = screen.getByRole('complementary', { name: 'Filters' })
    await userEvent.click(await within(sidebar).findByRole('button', { name: /^Search 3/ }))
    await screen.findAllByText('ubuntu-desktop.iso')
    api.deleteSearch.mockRejectedValueOnce(new Error('gone'))
    await userEvent.click(within(sidebar).getByRole('button', { name: 'Saved search settings' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Delete every search' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Delete all' }))
    await waitFor(() => expect(api.deleteSearch).toHaveBeenCalledWith(3))
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(screen.getAllByText('ubuntu-desktop.iso').length).toBeGreaterThan(0)
  })

  it('closes the keyboard of a touchscreen once a search starts, and keeps the field focused elsewhere', async () => {
    renderView()
    await userEvent.type(field(), 'ubuntu{Enter}')
    expect(field()).toHaveFocus()
    const touch = vi.spyOn(window, 'matchMedia').mockImplementation(query => ({ matches: query === '(pointer: coarse)', addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Search' })).toBeInTheDocument())
    await new Promise(resolve => setTimeout(resolve, 1000))
    await userEvent.type(field(), ' server{Enter}')
    expect(api.startSearch).toHaveBeenLastCalledWith('ubuntu server', 'enabled', 'all')
    expect(field()).not.toHaveFocus()
    touch.mockRestore()
  })

  it('asks for text instead of starting an empty search', async () => {
    renderView()
    await userEvent.click(screen.getByRole('button', { name: 'Search' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Fill in this field')
    expect(api.startSearch).not.toHaveBeenCalled()
  })

  it('adds a result with a category and folder through its plugin, and starts with them next time', async () => {
    api.downloadSearchTorrent.mockClear()
    renderView()
    await search()
    await screen.findAllByText('ubuntu-desktop.iso')
    const ask = async () => {
      await userEvent.click(screen.getAllByRole('button', { name: /^Add/ }).filter(button => !button.closest('[role="toolbar"]'))[0])
      return screen.findByRole('dialog')
    }
    let dialog = await ask()
    await within(dialog).findByRole('option', { name: 'linux' })
    await userEvent.selectOptions(within(dialog).getByLabelText('Category'), 'linux')
    await userEvent.type(within(dialog).getByLabelText(/^Save path/), '/data/iso')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }))
    await waitFor(() => expect(api.addTorrentUrl).toHaveBeenCalledWith('https://example.org/0.torrent', { savePath: '/data/iso', category: 'linux', downloader: 'demo' }))
    expect(api.downloadSearchTorrent).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    dialog = await ask()
    expect(within(dialog).getByLabelText(/^Save path/)).toHaveValue('/data/iso')
    localStorage.removeItem('qbminimal.addPlace')
  })

  it('asks for no folder where qBittorrent takes none for a plugin\'s download', async () => {
    api.getWebApiVersion.mockResolvedValueOnce('2.11.4')
    renderView()
    await search()
    await screen.findAllByText('ubuntu-desktop.iso')
    await userEvent.click(screen.getAllByRole('button', { name: /^Add/ }).filter(button => !button.closest('[role="toolbar"]'))[0])
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).queryByLabelText('Category')).toBeNull()
    expect(within(dialog).getByText(/default settings/)).toBeInTheDocument()
  })

  it('adds the ticked results together', async () => {
    renderView()
    await search()
    await screen.findAllByText('ubuntu-desktop.iso')
    for (const name of ['ubuntu-desktop.iso', 'ubuntu-server.iso']) {
      await userEvent.click(screen.getAllByRole('checkbox', { name: `Select ${name}` })[0])
    }
    const bar = screen.getByRole('toolbar', { name: 'Selected results' })
    await userEvent.click(within(bar).getByRole('button', { name: 'Add' }))
    expect(screen.getByRole('heading', { name: 'Add 2 torrents?' })).toBeInTheDocument()
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Add' }))
    await waitFor(() => expect(api.downloadSearchTorrent).toHaveBeenCalledTimes(2))
    expect(api.downloadSearchTorrent).toHaveBeenCalledWith('https://example.org/1.torrent', 'demo')
    await waitFor(() => expect(screen.queryByRole('toolbar', { name: 'Selected results' })).not.toBeInTheDocument())
  })

  const askToAdd = async () => {
    renderView()
    await search()
    await screen.findByText('ubuntu-server.iso')
    await userEvent.click(screen.getAllByRole('button', { name: /^Add/ }).find(button => button.closest('table'))!)
    return screen.findByRole('dialog')
  }

  it('adds with Enter, right away and from the folder field', async () => {
    localStorage.removeItem('qbminimal.addPlace')
    api.downloadSearchTorrent.mockClear()
    await askToAdd()
    await userEvent.keyboard('{Enter}')
    await waitFor(() => expect(api.downloadSearchTorrent).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    api.addTorrentUrl.mockClear()
    await userEvent.click(screen.getAllByRole('button', { name: /^Add/ }).find(button => button.closest('table'))!)
    await userEvent.type(within(await screen.findByRole('dialog')).getByLabelText(/^Save path/), '/data/iso{Enter}')
    await waitFor(() => expect(api.addTorrentUrl).toHaveBeenCalledTimes(1))
    localStorage.removeItem('qbminimal.addPlace')
  })

  it('keeps the remembered category and folder when qBittorrent takes none', async () => {
    const place = JSON.stringify({ savePath: '/data/iso', category: 'linux' })
    localStorage.setItem('qbminimal.addPlace', place)
    api.getWebApiVersion.mockResolvedValue('2.11.4')
    const dialog = await askToAdd()
    await within(dialog).findByText(/default settings/)
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(localStorage.getItem('qbminimal.addPlace')).toBe(place)
    api.getWebApiVersion.mockResolvedValue('2.16.2')
    localStorage.removeItem('qbminimal.addPlace')
  })

  it('tries only the results that failed again', async () => {
    // Nothing shows them here, so those of earlier tests are still open and would be counted.
    toast.dismiss()
    const failedToast = vi.spyOn(toast, 'error')
    renderView()
    await search()
    await screen.findAllByText('ubuntu-desktop.iso')
    for (const name of ['ubuntu-desktop.iso', 'ubuntu-server.iso']) {
      await userEvent.click(screen.getAllByRole('checkbox', { name: `Select ${name}` })[0])
    }
    api.downloadSearchTorrent.mockClear()
    api.downloadSearchTorrent.mockImplementation(async (url?: string) => { if (url !== 'https://example.org/1.torrent') throw new Error('Refused') })
    try {
      await userEvent.click(within(screen.getByRole('toolbar', { name: 'Selected results' })).getByRole('button', { name: 'Add' }))
      await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Add' }))
      expect(await screen.findByRole('heading', { name: 'Add this torrent?' })).toBeInTheDocument()
      expect(within(screen.getByRole('dialog')).queryByText('ubuntu-server.iso')).not.toBeInTheDocument()
      expect(api.downloadSearchTorrent).toHaveBeenCalledTimes(2)
      // One each, so neither says "1 torrents".
      expect(toast.getToasts().map(shown => 'title' in shown && shown.title)).toContain('Added to qBittorrent')
      expect(failedToast).toHaveBeenCalledWith('Couldn\'t add the torrent', expect.anything())
    } finally {
      api.downloadSearchTorrent.mockImplementation(async () => {})
    }
  })

  it('leaves room for the buttons of a result at a larger text size', async () => {
    localStorage.setItem('qbminimal.textSize', 'larger')
    renderView()
    await search()
    await screen.findAllByText('ubuntu-desktop.iso')
    const widths = [...document.querySelectorAll('colgroup')[0].children].map(col => (col as HTMLElement).style.width)
    // The tick boxes first and the buttons before the filler, both 125%.
    expect([widths[0], widths.at(-2)]).toEqual(['50px', '120px'])
    // A click on a column's edge, without a drag, keeps the widths as they are.
    vi.spyOn(HTMLElement.prototype, 'setPointerCapture').mockImplementation(() => {})
    const edge = screen.getByRole('separator', { name: 'Resize Name' })
    fireEvent.pointerDown(edge, { clientX: 100 })
    fireEvent.pointerUp(edge, { clientX: 100 })
    expect(localStorage.getItem('qbminimal.searchWidths')).toBeNull()
  })

  it('ticks a card when it is tapped, and asks to add only from its add icon', async () => {
    localStorage.setItem('qbminimal.searchView', 'cards')
    renderView()
    await search()
    await userEvent.click(await screen.findByText('ubuntu-server.iso'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Select ubuntu-server.iso' })).toBeChecked()
    expect(screen.getByRole('toolbar', { name: 'Selected results' })).toBeInTheDocument()
    await userEvent.click(screen.getByText('ubuntu-server.iso'))
    expect(screen.getByRole('checkbox', { name: 'Select ubuntu-server.iso' })).not.toBeChecked()
    await userEvent.click(screen.getByRole('button', { name: 'Add ubuntu-desktop.iso' }))
    expect(screen.getByRole('heading', { name: 'Add this torrent?' })).toBeInTheDocument()
    localStorage.removeItem('qbminimal.searchView')
  })

  it('starts ticking cards on touch screens with a finger held on one, as on the torrent cards', async () => {
    const real = window.matchMedia
    // A touch screen: no fine pointer, everything else as in the other tests.
    window.matchMedia = ((query: string) => ({ ...real(query), matches: /min-width:/.test(query) })) as typeof window.matchMedia
    localStorage.setItem('qbminimal.searchView', 'cards')
    try {
      renderView()
      await search()
      // The cards only: the table's select-all box is there too, hidden by the styles.
      const cards = () => within(screen.getByText('ubuntu-server.iso').closest('ul')!)
      await screen.findByText('ubuntu-server.iso')
      expect(cards().queryAllByRole('checkbox')).toHaveLength(0)
      // A tap alone does nothing yet.
      await userEvent.click(screen.getByText('ubuntu-server.iso'))
      expect(cards().queryAllByRole('checkbox')).toHaveLength(0)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      // Held, it ticks, and the boxes show.
      fireEvent.pointerDown(screen.getByText('ubuntu-server.iso'), { pointerType: 'touch', clientX: 10, clientY: 10 })
      await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Select ubuntu-server.iso' })).toBeChecked(), { timeout: 1500 })
      fireEvent.pointerUp(screen.getByText('ubuntu-server.iso'), { pointerType: 'touch' })
      // Now a tap ticks another.
      await userEvent.click(screen.getByText('ubuntu-desktop.iso'))
      expect(screen.getByRole('checkbox', { name: 'Select ubuntu-desktop.iso' })).toBeChecked()
    } finally {
      window.matchMedia = real
      localStorage.removeItem('qbminimal.searchView')
    }
  })

  it('counts and adds only the ticked results a filter still shows', async () => {
    renderView()
    await search()
    await screen.findAllByText('ubuntu-desktop.iso')
    for (const name of ['ubuntu-desktop.iso', 'ubuntu-server.iso']) await userEvent.click(within(screen.getAllByRole('table').at(-1)!).getByRole('checkbox', { name: `Select ${name}` }))
    const bar = await screen.findByRole('toolbar', { name: 'Selected results' })
    expect(bar).toHaveTextContent('2/2 selected')
    // The server result has 9 seeds, the desktop one 10.
    expect(screen.getByText('2 results')).toBeInTheDocument()
    await userEvent.click(within(screen.getAllByRole('table')[0]).getByRole('button', { name: 'Filter Seeds' }))
    await userEvent.type(await screen.findByLabelText('From'), '10')
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }))
    await waitFor(() => expect(within(screen.getAllByRole('table').at(-1)!).queryByText('ubuntu-server.iso')).toBeNull())
    expect(screen.getByText('1 of 2 results')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('toolbar', { name: 'Selected results' })).toHaveTextContent('1/1 selected'))
  })

  it('does not say nothing was found while a saved search loads, or when it could not be loaded', async () => {
    localStorage.setItem('qbminimal.keepSearches', 'on')
    api.state.searches = [{ id: 7, status: 'Stopped', total: 2 }]
    let answer = (_ok: boolean) => {}
    api.getSearchResults.mockImplementationOnce(() => new Promise((resolve, reject) => { answer = ok => (ok ? resolve({ results: [], status: 'Stopped' } as never) : reject(new Error('offline'))) }))
    renderView()
    await userEvent.click(await screen.findByRole('button', { name: /^Search 7/ }))
    await waitFor(() => expect(api.getSearchResults).toHaveBeenCalledWith(7))
    expect(screen.queryByText('Nothing found')).toBeNull()
    answer(false)
    expect(await screen.findByText('Couldn\'t load the results')).toBeInTheDocument()
    expect(screen.queryByText('Nothing found')).toBeNull()
  })

  it('leaves the next result\'s question open when the one before is answered late', async () => {
    renderView()
    await search()
    await screen.findAllByText('ubuntu-desktop.iso')
    let answer = () => {}
    api.downloadSearchTorrent.mockImplementationOnce(() => new Promise(resolve => { answer = () => resolve(undefined) }))
    const table = () => within(screen.getAllByRole('table').at(-1)!)
    await userEvent.click(table().getByRole('button', { name: 'Add ubuntu-desktop.iso' }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Add' }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))
    await userEvent.click(table().getByRole('button', { name: 'Add ubuntu-server.iso' }))
    answer()
    await waitFor(() => expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Add' })).toBeEnabled())
    expect(screen.getByRole('dialog')).toHaveTextContent('ubuntu-server.iso')
  })

  it('keeps the results when the filters are cleared with no category picked', async () => {
    renderView()
    await search()
    await screen.findByText('ubuntu-server.iso')
    await userEvent.click(screen.getByRole('button', { name: /^Plugins/, expanded: false }))
    await userEvent.click(screen.getByRole('checkbox', { name: /^Demo/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(screen.getByRole('checkbox', { name: /^Demo/ })).not.toBeChecked()
    expect(api.startSearch).toHaveBeenCalledTimes(1)
  })

  it('searches in a category picked while another search runs', async () => {
    api.state.status = 'Running'
    renderView()
    await search()
    await screen.findByText('ubuntu-server.iso')
    await userEvent.click(screen.getByRole('button', { name: /^Categories/, expanded: false }))
    await userEvent.click(screen.getByRole('checkbox', { name: /^Movies/ }))
    await waitFor(() => expect(api.startSearch).toHaveBeenLastCalledWith('ubuntu', 'enabled', 'movies'))
    expect(api.stopSearch).toHaveBeenCalledWith(1)
  })

  it('asks for the last results once a search is stopped', async () => {
    api.state.status = 'Running'
    renderView()
    await search()
    await screen.findByText('ubuntu-server.iso')
    api.stopSearch.mockImplementationOnce(async () => { api.getSearchResults.mockClear(); return undefined })
    await userEvent.click(screen.getByRole('button', { name: 'Stop search' }))
    await waitFor(() => expect(api.getSearchResults).toHaveBeenCalledTimes(1))
  })

  it('asks for the last results once a search is stopped after a minute', async () => {
    api.state.status = 'Running'
    renderView()
    await search()
    await screen.findByText('ubuntu-server.iso')
    const now = Date.now()
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 61_000)
    api.stopSearch.mockImplementationOnce(async () => { api.getSearchResults.mockClear(); return undefined })
    await waitFor(() => expect(api.stopSearch).toHaveBeenCalledTimes(1), { timeout: 3000 })
    clock.mockRestore()
    await waitFor(() => expect(api.getSearchResults).toHaveBeenCalledTimes(1))
  })

  it('leaves a newer search open when an older one is deleted late', async () => {
    localStorage.setItem('qbminimal.keepSearches', 'on')
    renderView()
    await search()
    await screen.findByText('ubuntu-server.iso')
    let answer = () => {}
    api.deleteSearch.mockImplementationOnce(() => new Promise<void>(resolve => { answer = resolve }))
    await userEvent.click(await screen.findByRole('button', { name: 'Delete search ubuntu' }))
    // The button ignores a click just after a search ended.
    await new Promise(resolve => setTimeout(resolve, 450))
    await userEvent.clear(field())
    await search('debian')
    await waitFor(() => expect(api.startSearch).toHaveBeenCalledTimes(2))
    await screen.findByText('ubuntu-server.iso')
    answer()
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(screen.getByText('ubuntu-server.iso')).toBeInTheDocument()
  })

  it('keeps equal results in the order they were found, whatever they were sorted by before', async () => {
    const results = ['c', 'a', 'b'].map(name => ({ fileName: `file-${name}`, fileUrl: `https://example.org/${name}`, fileSize: 1, nbSeeders: 1, nbLeechers: 0, siteUrl: '', descrLink: '', engineName: 'demo', pubDate: 0 }))
    api.getSearchResults.mockResolvedValueOnce({ results, status: 'Stopped' } as never)
    renderView()
    await search()
    await screen.findAllByText('file-a')
    const names = () => within(screen.getAllByRole('table').at(-1)!).getAllByText(/^file-/).map(cell => cell.textContent)
    const sortBy = (name: RegExp) => userEvent.click(within(screen.getAllByRole('table').at(0)!).getAllByRole('button', { name })[0])
    expect(names()).toEqual(['file-c', 'file-a', 'file-b'])
    await sortBy(/^Name/)
    expect(names()).toEqual(['file-a', 'file-b', 'file-c'])
    await sortBy(/^Size/)
    expect(names()).toEqual(['file-c', 'file-a', 'file-b'])
  })
})

it('unticks a single result once it is added', async () => {
  api.state.status = 'Stopped'
  api.state.searches = []
  forgetShownSearch()
  renderView()
  await search()
  await screen.findAllByText('ubuntu-desktop.iso')
  await userEvent.click(screen.getAllByRole('checkbox', { name: 'Select ubuntu-desktop.iso' })[0])
  await userEvent.click(within(screen.getByRole('toolbar', { name: 'Selected results' })).getByRole('button', { name: 'Add' }))
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Add' }))
  await waitFor(() => expect(screen.queryByRole('toolbar', { name: 'Selected results' })).not.toBeInTheDocument())
})
