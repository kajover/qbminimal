// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, expect, it, vi } from 'vitest'

const result = (name: string) => ({ fileName: name, fileUrl: `https://example.org/${name}.torrent`, fileSize: 1, nbSeeders: 1, nbLeechers: 0, siteUrl: '', descrLink: '', engineName: 'demo', pubDate: 0 })
const api = vi.hoisted(() => ({
  searches: [] as { id: number; status: string; total: number }[],
  found: {} as Record<number, string[]>,
  searchPlugins: vi.fn(),
  startSearch: vi.fn(),
  getSearchStatus: vi.fn(),
  deleteSearch: vi.fn(async () => undefined),
  addTorrentUrl: vi.fn(),
  downloadSearchTorrent: vi.fn(),
}))
vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>()
  const more = {
    getSearchResults: async (id: number) => ({ results: (api.found[id] ?? []).map(result), status: api.searches.find(search => search.id === id)?.status }),
    getWebApiVersion: async () => '2.11',
  }
  const all = { ...api, ...more }
  return { ...actual, qbitClient: new Proxy(all, { get: (target, key) => (key in target ? target[key as keyof typeof target] : async () => []) }) }
})
const { SearchView } = await import('./SearchView')
const { forgetShownSearch } = await import('@/hooks/useSearchJob')
const { forgetPages } = await import('@/hooks/useRemembered')

// Answers count as fresh for a while, as in the app.
const renderView = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 5000 } } })}><SearchView /></QueryClientProvider>)

beforeEach(() => {
  forgetShownSearch()
  forgetPages()
  localStorage.clear()
  localStorage.setItem('qbminimal.searchSidebar', 'open')
  localStorage.setItem('qbminimal.keepSearches', 'on')
  localStorage.setItem('qbminimal.searchPatterns', JSON.stringify({ 1: 'first', 2: 'second' }))
  api.searches = [{ id: 1, status: 'Running', total: 1 }, { id: 2, status: 'Stopped', total: 1 }]
  api.found = { 1: ['early'], 2: ['other'], 3: ['new-a', 'new-b', 'new-c'] }
  api.searchPlugins.mockReset().mockResolvedValue([{ name: 'demo', enabled: true, version: '1' }])
  api.getSearchStatus.mockReset().mockImplementation(async () => [...api.searches])
  api.startSearch.mockReset().mockImplementation(async () => { api.searches.push({ id: 3, status: 'Stopped', total: 3 }); return { id: 3 } })
  api.downloadSearchTorrent.mockReset().mockResolvedValue(undefined)
})

it('shows everything a search found when it ended just before it was opened again', async () => {
  renderView()
  await userEvent.click(await screen.findByRole('button', { name: /^first/ }))
  await screen.findAllByText('early')
  await userEvent.click(screen.getByRole('button', { name: /^second/ }))
  await screen.findAllByText('other')
  api.searches[0] = { id: 1, status: 'Stopped', total: 2 }
  api.found[1] = ['early', 'late']
  // A new search has the list of searches read again.
  const field = screen.getByRole('searchbox', { name: 'Search for' })
  await userEvent.clear(field)
  await userEvent.type(field, 'third{Enter}')
  await screen.findAllByText('new-a')
  await waitFor(() => expect(within(document.getElementById('search-sidebar')!).queryByRole('button', { name: 'Stop search' })).toBeNull())
  await userEvent.click(screen.getByRole('button', { name: /^first/ }))
  expect((await screen.findAllByText('late')).length).toBeGreaterThan(0)
})

it('keeps results ticked while others were still being added', async () => {
  let answer = () => {}
  renderView()
  await userEvent.type(screen.getByRole('searchbox', { name: 'Search for' }), 'third{Enter}')
  await screen.findAllByText('new-a')
  await userEvent.click(screen.getByRole('checkbox', { name: 'Select new-a' }))
  await userEvent.click(screen.getByRole('checkbox', { name: 'Select new-b' }))
  api.downloadSearchTorrent.mockImplementation(() => new Promise<void>(resolve => { answer = resolve }))
  await userEvent.click(within(screen.getByRole('toolbar', { name: 'Selected results' })).getByRole('button', { name: 'Add' }))
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Add' }))
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))
  await userEvent.click(screen.getByRole('checkbox', { name: 'Select new-c' }))
  answer()
  await waitFor(() => expect(api.downloadSearchTorrent).toHaveBeenCalledTimes(2))
  answer()
  await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Select new-a' })).not.toBeChecked())
  expect(screen.getByRole('checkbox', { name: 'Select new-c' })).toBeChecked()
})

it('does not say there are no searches or plugins while they load, or when they could not be loaded', async () => {
  api.getSearchStatus.mockImplementation(() => new Promise(() => {}))
  api.searchPlugins.mockRejectedValue(new Error('no'))
  localStorage.setItem('qbminimal.searchSidebarFolded', '[]')
  renderView()
  expect(await screen.findByText('Couldn\'t load plugins')).toBeInTheDocument()
  expect(screen.getByText('Loading...')).toBeInTheDocument()
  expect(screen.queryByText('No saved searches yet.')).toBeNull()
  expect(screen.queryByText('No plugins enabled.')).toBeNull()
})

it('counts repeated results once in the saved search too, as above the filters', async () => {
  api.searches[1].total = 3
  api.found[2] = ['same', 'same', 'other']
  renderView()
  expect((await screen.findByRole('button', { name: /^second/ })).textContent).toContain('3')
  await userEvent.click(screen.getByRole('button', { name: /^second/ }))
  await screen.findAllByText('same')
  await waitFor(() => expect(screen.getByRole('button', { name: /^second/ }).textContent).toContain('2'))
})

it('ticks a range with Shift, instead of selecting the text in between', async () => {
  renderView()
  await userEvent.click(await screen.findByRole('button', { name: /^first/ }))
  const row = (await screen.findAllByText('early')).map(element => element.closest('tr')).find(Boolean)!
  // False: the browser's own selecting is stopped.
  expect(fireEvent.mouseDown(row, { shiftKey: true })).toBe(false)
  expect(fireEvent.mouseDown(row)).toBe(true)
})

it('searches in the category picked while the first search was still starting', async () => {
  const answers: ((job: { id: number }) => void)[] = []
  api.startSearch.mockImplementation(() => new Promise((resolve) => { answers.push(resolve) }))
  api.found = { 3: ['anywhere'], 4: ['a-movie'] }
  api.searchPlugins.mockResolvedValue([{ name: 'demo', enabled: true, version: '1', supportedCategories: [{ id: 'movies', name: 'Movies' }] }])
  renderView()
  await userEvent.type(await screen.findByRole('searchbox', { name: 'Search for' }), 'third{Enter}')
  await waitFor(() => expect(answers).toHaveLength(1))
  await userEvent.click(screen.getByRole('button', { name: 'Categories' }))
  await userEvent.click(await screen.findByRole('checkbox', { name: /^Movies/ }))
  await waitFor(() => expect(answers).toHaveLength(2))
  expect(api.startSearch.mock.lastCall?.[2]).toBe('movies')
  // The first one's answer comes last, and doesn't bring its results back.
  answers[1]({ id: 4 })
  await screen.findAllByText('a-movie')
  answers[0]({ id: 3 })
  await waitFor(() => expect(api.deleteSearch).toHaveBeenCalledWith(3))
  expect(screen.queryByText('anywhere')).toBeNull()
})
