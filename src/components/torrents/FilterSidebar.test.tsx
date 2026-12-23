// @vitest-environment jsdom
import { writeStored } from '@/lib/storage'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { parseFilterViews } from '@/lib/filterViews'
import type { Torrent } from '@/types'

const torrent = (hash: string, name: string, category: string, tags: string): Partial<Torrent> => ({
  hash, name, category, tags, state: 'uploading', progress: 1, size: 1000, total_size: 1000, amount_left: 0, completed: 1000,
  dlspeed: 0, upspeed: 0, uploaded: 0, ratio: 1, eta: 8640000, num_seeds: 1, num_complete: 1, num_leechs: 0, num_incomplete: 0,
  tracker: '', trackers_count: 0, magnet_uri: '', force_start: false, auto_tmm: false, priority: 0, added_on: 1, completion_on: 2, save_path: '/data',
})

const api = vi.hoisted(() => ({
  getMainData: async () => ({
    rid: 1,
    full_update: true,
    torrents: {
      h0: torrent('h0', 'alpha', 'Linux', 'iso'),
      h1: torrent('h1', 'bravo', 'Video', 'hd'),
      h2: torrent('h2', 'charlie', '', ''),
    },
    server_state: { dl_info_speed: 0, up_info_speed: 0 },
  }),
  getCategories: vi.fn(async (): Promise<Record<string, { name: string; savePath: string }>> => ({})),
  getTags: async () => ['iso', 'hd'],
  getWebApiVersion: vi.fn(async () => '2.11.3'),
  createCategory: vi.fn(async () => undefined),
  editCategory: vi.fn(async () => undefined),
  setCategory: vi.fn(async () => undefined),
  removeCategories: vi.fn(async () => undefined),
  createTags: vi.fn(async () => undefined),
  addTags: vi.fn(async () => undefined),
  removeTags: vi.fn(async () => undefined),
  deleteTags: vi.fn(async () => undefined),
}))

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>()
  return { ...actual, qbitClient: new Proxy(api, { get: (target, key) => (key in target ? target[key as keyof typeof target] : async () => []) }) }
})

const { TorrentsView } = await import('./TorrentsView')

async function openSidebar() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><TorrentsView /></QueryClientProvider>)
  await screen.findByText('alpha')
  await userEvent.click(screen.getByRole('button', { name: /^Search and filter/ }))
  const sidebar = screen.getByRole('complementary', { name: 'Filters' })
  await within(sidebar).findByRole('checkbox', { name: /Video/ })
  return sidebar
}

const shown = () => ['alpha', 'bravo', 'charlie'].filter(name => within(screen.getAllByRole('grid').at(-1)!).queryByText(name))

const CATEGORIES = { Linux: { name: 'Linux', savePath: '/data/linux' }, Video: { name: 'Video', savePath: '' } }

describe('the filter sidebar', () => {
  it('leaves out tracker problems where qBittorrent doesn\'t tell them', async () => {
    const sidebar = await openSidebar()
    await userEvent.click(within(sidebar).getByRole('button', { name: 'Show empty statuses' }))
    expect(within(sidebar).getByRole('checkbox', { name: /^Errored/ })).toBeInTheDocument()
    expect(within(sidebar).queryByRole('checkbox', { name: /^Tracker error/ })).toBeNull()
  })

  beforeEach(() => {
    for (const mock of [api.createCategory, api.editCategory, api.setCategory, api.removeCategories, api.createTags, api.addTags, api.removeTags, api.deleteTags]) mock.mockClear()
    api.getCategories.mockResolvedValue(CATEGORIES)
    api.getWebApiVersion.mockResolvedValue('2.11.3')
  })

  it('shows torrents in any of the chosen categories, and those without one', async () => {
    const sidebar = await openSidebar()
    await userEvent.click(within(sidebar).getByRole('checkbox', { name: /Linux/ }))
    expect(shown()).toEqual(['alpha'])
    await userEvent.click(within(sidebar).getByRole('checkbox', { name: /Video/ }))
    expect(shown()).toEqual(['alpha', 'bravo'])
    await userEvent.click(within(sidebar).getByRole('checkbox', { name: /Uncategorized/ }))
    expect(shown()).toEqual(['alpha', 'bravo', 'charlie'])
    await userEvent.click(within(sidebar).getByRole('checkbox', { name: /Linux/ }))
    expect(shown()).toEqual(['bravo', 'charlie'])
  })

  it('counts 0 torrents when the filters leave none', async () => {
    const sidebar = await openSidebar()
    await userEvent.type(document.getElementById('torrent-search')!, 'nothing like it')
    expect(await within(sidebar).findByText('0 torrents', {}, { timeout: 3000 })).toBeInTheDocument()
  })

  it('combines tags with categories', async () => {
    const sidebar = await openSidebar()
    // How many torrents show, of all of them once filtered.
    expect(within(sidebar).getByText('3 torrents')).toBeInTheDocument()
    await userEvent.click(within(sidebar).getByRole('checkbox', { name: /Untagged/ }))
    await userEvent.click(within(sidebar).getByRole('checkbox', { name: /^iso/ }))
    expect(shown()).toEqual(['alpha', 'charlie'])
    expect(within(sidebar).getByText('2 of 3 torrents')).toBeInTheDocument()
    await userEvent.click(within(sidebar).getByRole('checkbox', { name: /Linux/ }))
    expect(shown()).toEqual(['alpha'])
  })

  it('keeps a picked category that was deleted elsewhere, so it can be let go', async () => {
    const sidebar = await openSidebar()
    await userEvent.click(within(sidebar).getByRole('checkbox', { name: /Linux/ }))
    api.getCategories.mockResolvedValue({ Video: CATEGORIES.Video })
    const before = api.getCategories.mock.calls.length
    act(() => { window.dispatchEvent(new Event('visibilitychange')) })
    await waitFor(() => expect(api.getCategories.mock.calls.length).toBeGreaterThan(before))
    await act(async () => {})
    await userEvent.click(within(sidebar).getByRole('checkbox', { name: /Linux/ }))
    expect(shown()).toEqual(['alpha', 'bravo', 'charlie'])
    await waitFor(() => expect(within(sidebar).queryByRole('checkbox', { name: /Linux/ })).toBeNull())
  })

  it('deletes a category from its menu and stops filtering by it', async () => {
    const sidebar = await openSidebar()
    await userEvent.click(within(sidebar).getByRole('checkbox', { name: /Linux/ }))
    fireEvent.contextMenu(within(sidebar).getByText('Linux', { selector: 'button span' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('Delete the Linux category?')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))

    expect(api.removeCategories).toHaveBeenCalledWith(['Linux'])
    await waitFor(() => expect(shown()).toEqual(['alpha', 'bravo', 'charlie']))
  })

  it('gives the focus back to the choice when its menu is closed', async () => {
    const sidebar = await openSidebar()
    fireEvent.contextMenu(within(sidebar).getByText('Linux', { selector: 'button span' }))
    await screen.findByRole('menuitem', { name: 'Delete' })
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(within(sidebar).getByRole('checkbox', { name: /Linux/ })).toHaveFocus())
  })

  it('stops filtering by the subcategories deleted along with a category', async () => {
    api.getCategories.mockResolvedValue({ ...CATEGORIES, 'Linux/Old': { name: 'Linux/Old', savePath: '' } })
    const sidebar = await openSidebar()
    await userEvent.click(within(sidebar).getByRole('checkbox', { name: /Linux\/Old/ }))
    expect(screen.getByText('No torrents match these filters')).toBeInTheDocument()
    fireEvent.contextMenu(within(sidebar).getByText('Linux', { selector: 'button span' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(shown()).toEqual(['alpha', 'bravo', 'charlie']))
  })

  it.each([['2.11.3', 'will have no category'], ['2.15.1', 'move to the Linux category']])('says where a deleted subcategory\'s torrents go in Web API %s', async (version, text) => {
    api.getWebApiVersion.mockResolvedValue(version)
    api.getCategories.mockResolvedValue({ ...CATEGORIES, 'Linux/Old': { name: 'Linux/Old', savePath: '' } })
    const sidebar = await openSidebar()
    fireEvent.contextMenu(within(sidebar).getByText('Linux/Old', { selector: 'button span' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    expect(await screen.findByRole('dialog')).toHaveTextContent(text)
  })

  it.each([['2.11.4', 0], ['2.15.1', 1]])('saves an unchanged category, which Web API %s may refuse', async (version, calls) => {
    api.getWebApiVersion.mockResolvedValue(version)
    const sidebar = await openSidebar()
    fireEvent.contextMenu(within(sidebar).getByText('Linux', { selector: 'button span' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit category' }))
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(api.editCategory).toHaveBeenCalledTimes(calls)
  })

  it('can save a rename again that stopped halfway', async () => {
    const sidebar = await openSidebar()
    fireEvent.contextMenu(within(sidebar).getByText('Linux', { selector: 'button span' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit category' }))
    const dialog = await screen.findByRole('dialog')
    const name = within(dialog).getByRole('textbox', { name: 'Name' })
    await userEvent.clear(name)
    await userEvent.type(name, 'Distros')
    // qBittorrent makes the new one, then can't be reached.
    api.createCategory.mockImplementationOnce(async () => { api.getCategories.mockResolvedValue({ ...CATEGORIES, Distros: { name: 'Distros', savePath: '/data/linux' } } as never); return undefined })
    api.setCategory.mockRejectedValueOnce(new Error('Failed to fetch'))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.setCategory).toHaveBeenCalledTimes(1))
    await new Promise(resolve => { setTimeout(resolve, 50) })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.removeCategories).toHaveBeenCalledWith(['Linux']))
    api.getCategories.mockResolvedValue(CATEGORIES as never)
  })

  it('creates a category with its save path', async () => {
    const sidebar = await openSidebar()
    await userEvent.click(within(sidebar).getByRole('button', { name: 'New category' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'New category name' }), 'Books')
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Save path (blank = default)' }), '/data/books')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }))
    expect(api.createCategory).toHaveBeenCalledWith('Books', '/data/books', { incomplete: 'global', downloadPath: '' })
  })

  it('renames a category, moving its torrents and keeping it chosen', async () => {
    const sidebar = await openSidebar()
    await userEvent.click(within(sidebar).getByRole('checkbox', { name: /Linux/ }))
    fireEvent.contextMenu(within(sidebar).getByText('Linux', { selector: 'button span' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit category' }))
    const dialog = await screen.findByRole('dialog')
    const name = within(dialog).getByRole('textbox', { name: 'Name' })
    await userEvent.clear(name)
    await userEvent.type(name, 'Distros')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(api.createCategory).toHaveBeenCalledWith('Distros', '/data/linux', { incomplete: 'global', downloadPath: '' })
    expect(api.setCategory).toHaveBeenCalledWith(['h0'], 'Distros')
    expect(api.removeCategories).toHaveBeenCalledWith(['Linux'])
  })

  it('renames a tag in its case only, in the saved views too', async () => {
    localStorage.setItem('qbminimal.filterViews', JSON.stringify([{ name: 'Mine', filters: { name: '', statuses: [], categories: [], tags: ['iso'], trackers: [] } }]))
    const sidebar = await openSidebar()
    await userEvent.click(within(sidebar).getByRole('checkbox', { name: /^iso/ }))
    fireEvent.contextMenu(within(sidebar).getByText('iso', { selector: 'button span' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Rename' }))
    const dialog = await screen.findByRole('dialog')
    const name = within(dialog).getByRole('textbox', { name: 'Name' })
    await userEvent.clear(name)
    await userEvent.type(name, 'ISO')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(api.addTags).toHaveBeenCalledWith(['h0'], ['ISO'])
    expect(api.deleteTags).toHaveBeenCalledWith(['iso'])
    await waitFor(() => expect(parseFilterViews(localStorage.getItem('qbminimal.filterViews'))[0].filters.tags).toEqual(['ISO']))
    localStorage.removeItem('qbminimal.filterViews')
  })

  it('changes only the save path when the name stays', async () => {
    const sidebar = await openSidebar()
    fireEvent.contextMenu(within(sidebar).getByText('Video', { selector: 'button span' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit category' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Save path (blank = default)' }), '/data/video')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(api.editCategory).toHaveBeenCalledWith('Video', '/data/video', { incomplete: 'global', downloadPath: '' })
    expect(api.createCategory).not.toHaveBeenCalled()
  })

  it('creates a subcategory with a folder of its own for incomplete files', async () => {
    const sidebar = await openSidebar()
    fireEvent.contextMenu(within(sidebar).getByText('Video', { selector: 'button span' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'New subcategory' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('textbox', { name: 'New category name' })).toHaveValue('Video/')
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'New category name' }), 'Films')
    await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: 'Incomplete files' }), 'own')
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Folder for incomplete files' }), '/data/incomplete')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }))
    expect(api.createCategory).toHaveBeenCalledWith('Video/Films', '', { incomplete: 'own', downloadPath: '/data/incomplete' })
  })

  it('keeps a filter picked while a category is still being renamed', async () => {
    const sidebar = await openSidebar()
    await userEvent.click(within(sidebar).getByRole('checkbox', { name: /Video/ }))
    let answer = () => {}
    api.removeCategories.mockImplementationOnce(() => new Promise(resolve => { answer = () => resolve(undefined) }))
    fireEvent.contextMenu(within(sidebar).getByText('Video', { selector: 'button span' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit category' }))
    const name = within(await screen.findByRole('dialog')).getByRole('textbox', { name: 'Name' })
    fireEvent.change(name, { target: { value: 'Films' } })
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.removeCategories).toHaveBeenCalled())
    fireEvent.click(within(sidebar).getByRole('checkbox', { name: /Uncategorized/, hidden: true }))
    answer()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(shown()).toEqual(['charlie'])
  })

  it('renames a tag on every torrent that has it, and refuses a name in use', async () => {
    const sidebar = await openSidebar()
    fireEvent.contextMenu(within(sidebar).getByText('iso', { selector: 'button span' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Rename' }))
    const dialog = await screen.findByRole('dialog')
    const name = within(dialog).getByRole('textbox', { name: 'Name' })
    await userEvent.clear(name)
    await userEvent.type(name, 'hd')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(api.createTags).not.toHaveBeenCalled()

    await userEvent.clear(name)
    await userEvent.type(name, 'image')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(api.createTags).toHaveBeenCalledWith(['image'])
    expect(api.addTags).toHaveBeenCalledWith(['h0'], ['image'])
    expect(api.removeTags).toHaveBeenCalledWith(['h0'], ['iso'])
    expect(api.deleteTags).toHaveBeenCalledWith(['iso'])
  })

  it('shows views as soon as they come from another browser, and lets none be emptied', async () => {
    localStorage.removeItem('qbminimal.filterViews')
    const sidebar = await openSidebar()
    // As lib/sharedSettings puts them in place.
    act(() => writeStored('qbminimal.filterViews', JSON.stringify([{ name: 'Elsewhere', filters: { categories: ['Video'] } }])))
    fireEvent.contextMenu(within(sidebar).getByText('Elsewhere', { selector: 'button span' }))
    expect(await screen.findByRole('menuitem', { name: 'Save the current filters in it' })).toHaveAttribute('aria-disabled', 'true')
    await userEvent.keyboard('{Escape}')
    localStorage.removeItem('qbminimal.filterViews')
  })

  it('offers only starting or stopping that would do something', async () => {
    const sidebar = await openSidebar()
    fireEvent.contextMenu(within(sidebar).getByText('Linux', { selector: 'button span' }))
    expect(await screen.findByRole('menuitem', { name: 'Start torrents' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('menuitem', { name: 'Stop torrents' })).not.toHaveAttribute('aria-disabled')
  })

  it('says which subcategories are deleted with a category', async () => {
    api.getCategories.mockResolvedValue({ ...CATEGORIES, 'Linux/Old': { name: 'Linux/Old', savePath: '' } })
    const sidebar = await openSidebar()
    fireEvent.contextMenu(within(sidebar).getByText('Linux', { selector: 'button span' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    expect(within(await screen.findByRole('dialog')).getByText('Its subcategories are deleted too: Linux/Old')).toBeInTheDocument()
    api.getCategories.mockResolvedValue(CATEGORIES as never)
  })

  it('gives a view no name another tab has used meanwhile', async () => {
    const mine = { name: 'Mine', filters: { categories: ['Linux'] } }
    localStorage.setItem('qbminimal.filterViews', JSON.stringify([mine]))
    const sidebar = await openSidebar()
    fireEvent.contextMenu(within(sidebar).getByText('Mine', { selector: 'button span' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Rename' }))
    localStorage.setItem('qbminimal.filterViews', JSON.stringify([mine, { name: 'Taken', filters: { categories: ['Video'] } }]))
    const name = within(await screen.findByRole('dialog')).getByRole('textbox')
    await userEvent.clear(name)
    await userEvent.type(name, 'Taken{Enter}')
    expect(parseFilterViews(localStorage.getItem('qbminimal.filterViews')).map(view => view.name)).toEqual(['Mine', 'Taken'])
    localStorage.removeItem('qbminimal.filterViews')
  })

  it('renames a saved view', async () => {
    localStorage.setItem('qbminimal.filterViews', JSON.stringify([{ name: 'Mine', filters: { categories: ['Linux'] } }]))
    const sidebar = await openSidebar()
    fireEvent.contextMenu(within(sidebar).getByText('Mine', { selector: 'button span' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Rename' }))
    const dialog = await screen.findByRole('dialog')
    const name = within(dialog).getByRole('textbox', { name: 'Name' })
    await userEvent.clear(name)
    await userEvent.type(name, 'Distros')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(within(sidebar).getByRole('button', { name: 'Distros' })).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem('qbminimal.filterViews')!)[0].name).toBe('Distros')
  })

  it('lists column filters in the sidebar, where they can be removed', async () => {
    localStorage.setItem('qbminimal.columnFilters.torrents', JSON.stringify({ name: { type: 'text', op: 'contains', value: 'al' } }))
    const sidebar = await openSidebar()
    expect(shown()).toEqual(['alpha'])
    // The funnel shows a dot while a column filter is on.
    expect(within(sidebar).getByRole('button', { name: 'Column filter (filters on)' })).toBeInTheDocument()
    const group = within(sidebar).getByRole('group', { name: 'Column filters' })
    await userEvent.click(within(group).getByRole('button', { name: /Remove filter/ }))
    expect(shown()).toEqual(['alpha', 'bravo', 'charlie'])
    expect(within(sidebar).queryByRole('group', { name: 'Column filters' })).toBeNull()
    expect(within(sidebar).getByRole('button', { name: 'Column filter' })).toBeInTheDocument()
  })

  it('filters a column the sidebar covers with the sidebar\'s own tick boxes', async () => {
    localStorage.setItem('qbminimal.columnFilters.torrents', JSON.stringify({ state: { type: 'set', values: ['uploading'] } }))
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><TorrentsView /></QueryClientProvider>)
    await screen.findAllByText('alpha')
    // An old Status column filter is gone, so nothing is hidden by it.
    expect(shown()).toEqual(['alpha', 'bravo', 'charlie'])

    await userEvent.click(screen.getByRole('button', { name: 'Filter Status' }))
    const popup = await screen.findByRole('dialog')
    await userEvent.click(within(popup).getByRole('checkbox', { name: /Errored/ }))
    expect(screen.getByText('No torrents match these filters')).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')

    // The same choice is ticked in the sidebar, and there's no column filter for it.
    await userEvent.click(screen.getByRole('button', { name: /^Search and filter/ }))
    const sidebar = screen.getByRole('complementary', { name: 'Filters' })
    expect(within(sidebar).getByRole('checkbox', { name: /Errored/ })).toHaveAttribute('aria-checked', 'true')
    expect(within(sidebar).queryByRole('group', { name: 'Column filters' })).toBeNull()
  })

  it('hides what a choice matches with Ctrl and a click, and lets it go with another click', async () => {
    const sidebar = await openSidebar()
    const linux = within(sidebar).getByRole('checkbox', { name: /Linux/ })
    const user = userEvent.setup()
    await user.keyboard('{Control>}')
    await user.click(linux)
    await user.keyboard('{/Control}')
    expect(shown()).toEqual(['bravo', 'charlie'])
    expect(linux).toHaveAttribute('aria-checked', 'false')
    await userEvent.click(linux)
    expect(shown()).toEqual(['alpha', 'bravo', 'charlie'])
  })

  it('narrows a section with its own search', async () => {
    const sidebar = await openSidebar()
    await userEvent.type(within(sidebar).getByRole('searchbox', { name: 'Search Categories' }), 'vid')
    expect(within(sidebar).queryByRole('checkbox', { name: /Linux/ })).toBeNull()
    expect(within(sidebar).getByRole('checkbox', { name: /Video/ })).toBeInTheDocument()
  })

  it('shows empty statuses only when asked, and folds trackers at first', async () => {
    const sidebar = await openSidebar()
    expect(within(sidebar).queryByRole('checkbox', { name: /Errored/ })).toBeNull()
    await userEvent.click(within(sidebar).getByRole('button', { name: 'Show empty statuses' }))
    expect(within(sidebar).getByRole('checkbox', { name: /Errored/ })).toBeInTheDocument()
    expect(within(sidebar).getByRole('button', { name: /Trackers/ })).toHaveAttribute('aria-expanded', 'false')
  })

  it('asks before deleting a view, and says when there are none', async () => {
    localStorage.setItem('qbminimal.filterViews', JSON.stringify([{ name: 'Mine', filters: { categories: ['Linux'] } }]))
    const sidebar = await openSidebar()
    fireEvent.contextMenu(within(sidebar).getByText('Mine', { selector: 'button span' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Remove this view' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(sidebar).getByText('Mine')).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))
    expect(within(sidebar).queryByRole('button', { name: 'Mine' })).toBeNull()
    expect(within(sidebar).getByText(/No saved views yet/)).toBeInTheDocument()
  })

  it('keeps a view saved in another tab when one is saved here', async () => {
    localStorage.removeItem('qbminimal.filterViews')
    const sidebar = await openSidebar()
    // The other tab, meanwhile.
    localStorage.setItem('qbminimal.filterViews', JSON.stringify([{ name: 'Elsewhere', filters: { categories: ['Video'] } }]))
    await userEvent.click(within(sidebar).getByRole('checkbox', { name: /Linux/ }))
    await userEvent.click(within(sidebar).getByRole('button', { name: 'Save as view' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'View name' }), 'Here{Enter}')
    expect(parseFilterViews(localStorage.getItem('qbminimal.filterViews')).map(view => view.name)).toEqual(['Elsewhere', 'Here'])
    localStorage.removeItem('qbminimal.filterViews')
  })
})
