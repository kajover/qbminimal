// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { addDraft, forgetDraft } from '@/lib/addDraft'
import { ApiError, qbitClient } from '@/lib/api'
import { disguiseTorrents, setIncognito } from '@/lib/incognito'
import { sendToAdd } from '@/lib/incoming'
import type { RSSFeed, Torrent } from '@/types'
import { FeedTree } from './rss/FeedTree'
import { ApiKeyField, CookiesEditor } from './settings/CustomFields'
import { AddTorrentDialog } from './torrents/AddTorrentView'
import { TorrentCreator } from './torrents/TorrentCreator'
import { WebSeedsSection } from './torrents/WebSeedsSection'

afterEach(forgetDraft)
const show = (page: ReactNode, version = '2.15.1') => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(['app', 'webApiVersion'], version)
  client.setQueryData(['torrent', 'h', 'webseeds'], [{ url: 'https://a.test/x' }])
  render(<QueryClientProvider client={client}>{page}</QueryClientProvider>)
}

it.each([['2.11.2', true], ['2.11.4', false]])('greys out changing web seeds where qBittorrent can only list them (Web API %s)', async (version, off) => {
  show(<WebSeedsSection hash="h" />, version)
  const edit = await screen.findByRole('button', { name: 'Edit https://a.test/x' })
  await waitFor(() => expect((edit as HTMLButtonElement).disabled).toBe(off))
  expect((screen.getByRole('textbox') as HTMLTextAreaElement).disabled).toBe(off)
  expect((screen.getByRole('button', { name: 'Remove https://a.test/x' }) as HTMLButtonElement).disabled).toBe(off)
})

it.each([['2.11.4', true], ['2.15.1', false]])('greys out a feed\'s own refresh time where qBittorrent has none (Web API %s)', async (version, off) => {
  const feed = { uid: 'u', path: 'Feed', title: 'Feed', url: 'https://a.test/rss', articles: [] } as unknown as RSSFeed
  show(<FeedTree feeds={[feed]} folders={[]} selected={null} onSelect={() => {}} onRefresh={() => {}} onMarkRead={() => {}} onPrompt={() => {}} />, version)
  await userEvent.click(screen.getByRole('button', { name: 'Actions for Feed' }))
  const item = await screen.findByRole('menuitem', { name: 'Refresh time' })
  await waitFor(() => expect(item.hasAttribute('data-disabled')).toBe(off))
})

it('keeps a file dropped beside the open Add dialog, which closes for the page', () => {
  show(<AddTorrentDialog open onOpenChange={() => {}} />)
  const file = new File(['x'], 'a.torrent')
  // As Layout does: the file is handed over, and the dialog is gone before it draws again.
  sendToAdd({ files: [file] })
  expect(addDraft.current.files).toEqual([file])
})

it.each([['2.11.4', true], ['2.15.1', false]])('greys out creating an API key where qBittorrent has none (Web API %s)', (version, off) => {
  show(<ApiKeyField value={undefined} />, version)
  expect((screen.getByRole('button', { name: /Create a key/ }) as HTMLButtonElement).disabled).toBe(off)
})

it('hides the file name in web seeds in incognito mode', () => {
  setIncognito(true)
  show(<WebSeedsSection hash="h" />)
  expect(screen.getByText('https://a.test/...')).toBeInTheDocument()
  expect(document.body.innerHTML).not.toContain('a.test/x')
  setIncognito(false)
  const magnet_uri = 'magnet:?xt=urn:btih:1&dn=Secret&ws=https%3A%2F%2Fa.test%2FSecret&tr=udp%3A%2F%2Ft'
  const [shown] = disguiseTorrents([{ hash: 'm', name: 'Secret', size: 1, save_path: '/d', magnet_uri } as Torrent])
  expect(shown.magnet_uri).not.toContain('Secret')
  expect(shown.magnet_uri).toContain('&tr=udp')
})

it.each([['2.11.2', true], ['2.11.4', false]])('greys out Force start while adding where qBittorrent ignores it (Web API %s)', (version, off) => {
  addDraft.current = { ...addDraft.current, showOptions: true }
  show(<AddTorrentDialog open onOpenChange={() => {}} />, version)
  expect((screen.getByLabelText('Force start') as HTMLButtonElement).disabled).toBe(off)
})

it('says which version cookies need', () => {
  show(<CookiesEditor />, '2.11.2')
  expect(screen.getByText('This needs qBittorrent 5.1 or newer.')).toBeInTheDocument()
})

it('opens a feed\'s menu by keyboard without opening the feed', async () => {
  const feed = { uid: 'u', path: 'Feed', title: 'Feed', url: 'https://a.test/rss', articles: [] } as unknown as RSSFeed
  const opened: (string | null)[] = []
  show(<FeedTree feeds={[feed]} folders={[]} selected={null} onSelect={uid => opened.push(uid)} onRefresh={() => {}} onMarkRead={() => {}} onPrompt={() => {}} />)
  screen.getByRole('button', { name: 'Actions for Feed' }).focus()
  await userEvent.keyboard('{Enter}')
  await screen.findByRole('menuitem', { name: 'Rename' })
  await userEvent.keyboard('{Enter}')
  expect(opened).toEqual([])
})

it('greys out creating a torrent where qBittorrent can\'t', async () => {
  vi.spyOn(qbitClient, 'getTorrentCreatorTasks').mockRejectedValue(new ApiError(404, 'Not Found'))
  show(<TorrentCreator />)
  await screen.findByText('Torrent creation needs qBittorrent 5.0 or newer.')
  expect(screen.getByRole('button', { name: 'Create torrent' })).toBeDisabled()
})
