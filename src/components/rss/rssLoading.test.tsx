// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { toast } from '@/hooks/use-toast'
import { ApiError, qbitClient } from '@/lib/api'
import type { RSSRule } from '@/types'
import { RSSView } from './RSSView'
import { RSSRules } from './RSSRules'

const show = (page: React.ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{page}</QueryClientProvider>)
const lost = () => Promise.reject(new Error('Failed to fetch'))
// The client keeps each method it hands out, so each is replaced once.
const feeds = vi.spyOn(qbitClient, 'getRSS')
const rules = vi.spyOn(qbitClient, 'getRSSRules')
const setRule = vi.spyOn(qbitClient, 'setRSSRule')
beforeEach(() => {
  feeds.mockReset().mockImplementation(lost)
  rules.mockReset().mockImplementation(lost)
  setRule.mockReset().mockResolvedValue(undefined)
})

it('says that the feeds couldn\'t be loaded, not that there are none', async () => {
  show(<RSSView />)
  expect(await screen.findByText('Couldn\'t load RSS')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Feeds' }))
  expect(screen.getByText('Couldn\'t load RSS')).toBeInTheDocument()
  expect(screen.queryByText(/No feeds yet/)).toBeNull()
})

it('offers to add the first feed right where there are none', async () => {
  feeds.mockReset().mockResolvedValue({ feeds: [], folders: [], articles: {} })
  show(<RSSView />)
  expect(await screen.findByText('No feeds yet.')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Add feed' }))
  expect(await screen.findByRole('dialog', { name: 'Add feed' })).toBeInTheDocument()
})

it('says that the rules are loading, or couldn\'t be loaded, not that there are none', async () => {
  let fail = () => {}
  rules.mockImplementation(() => new Promise((_, reject) => { fail = () => reject(new Error('Failed to fetch')) }))
  show(<RSSRules />)
  expect(screen.getByText('Loading...')).toBeInTheDocument()
  fail()
  expect(await screen.findByText('Couldn\'t load RSS')).toBeInTheDocument()
  expect(screen.queryByText(/No rules configured/)).toBeNull()
})

it('does not replace a rule that was made elsewhere with a new one of the same name', async () => {
  rules.mockResolvedValueOnce({})
  show(<RSSRules />)
  await screen.findByText(/No rules configured/)
  rules.mockResolvedValue({ Shows: { enabled: true, mustContain: 'theirs' } as RSSRule })
  await userEvent.click(screen.getByRole('button', { name: 'Add rule' }))
  await userEvent.type(screen.getByLabelText('Name'), 'Shows{Enter}')
  await waitFor(() => expect(rules).toHaveBeenCalledTimes(2))
  await new Promise(resolve => { setTimeout(resolve, 30) })
  expect(setRule).not.toHaveBeenCalled()
})

it('says so when qBittorrent before 5.2 did not add an article it already has', async () => {
  const feed = { uid: 'u', path: 'Feed', title: 'Feed', url: 'https://a.test/rss' }
  const article = { id: '1', title: 'Article one', torrentUrl: 'magnet:?xt=urn:btih:1', date: '', isRead: false }
  feeds.mockReset().mockResolvedValue({ feeds: [{ ...feed, articles: [article] }], folders: [], articles: { u: [article] } } as never)
  const add = vi.spyOn(qbitClient, 'addTorrentUrl').mockResolvedValue('Fails.' as never)
  const read = vi.spyOn(qbitClient, 'markAsRead').mockResolvedValue(undefined as never)
  const [good, bad] = [vi.spyOn(toast, 'success'), vi.spyOn(toast, 'error')]
  show(<RSSView />)
  await screen.findAllByText('Article one')
  await userEvent.click(screen.getByRole('button', { name: 'Download Article one' }))
  await waitFor(() => expect(bad).toHaveBeenCalled())
  expect(good).not.toHaveBeenCalled()
  expect(read).not.toHaveBeenCalled()
  // Newer ones answer 409 with "Conflict" only.
  add.mockRejectedValueOnce(new ApiError(409, 'Conflict'))
  await userEvent.click(screen.getByRole('button', { name: 'Download Article one' }))
  await waitFor(() => expect(bad).toHaveBeenLastCalledWith('Couldn\'t add the torrent', { description: expect.stringMatching(/may already be in your list/) }))
  // One that was added counts as read.
  add.mockResolvedValue('Ok.' as never)
  await userEvent.click(screen.getByRole('button', { name: 'Download Article one' }))
  await waitFor(() => expect(read).toHaveBeenCalledWith('Feed', '1'))
})

it('says that rules download nothing while automatic downloading is off', async () => {
  rules.mockResolvedValue({})
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(['preferences'], { rss_auto_downloading_enabled: false, rss_processing_enabled: true })
  render(<QueryClientProvider client={client}><RSSRules /></QueryClientProvider>)
  expect(screen.getByText(/^Automatic downloading is off/)).toBeInTheDocument()
  client.setQueryData(['preferences'], { rss_auto_downloading_enabled: true })
  await waitFor(() => expect(screen.queryByText(/^Automatic downloading is off/)).toBeNull())
})
