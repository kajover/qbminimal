// @vitest-environment jsdom
import { act, fireEvent, render, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactElement } from 'react'
import { expect, it, vi } from 'vitest'
import { qbitClient } from '@/lib/api'
import { SearchPluginsDialog } from './search/SearchPluginsDialog'
import { PeersTab } from './torrents/PeersTab'
import { TrackersTab } from './torrents/TrackersTab'
import { WebSeedsSection } from './torrents/WebSeedsSection'

// A box is emptied once its lines are added, but not of what was typed while that took place.
const forms: [string, 'addTrackers' | 'addPeers' | 'addWebSeeds' | 'installSearchPlugin', ReactElement, string, string][] = [
  ['trackers', 'addTrackers', <TrackersTab key="TrackersTab" hash="h" />, 'https://a.example/announce', 'https://b.example/announce'],
  ['peers', 'addPeers', <PeersTab key="PeersTab" hash="h" />, '1.2.3.4:5', '1.2.3.4:6'],
  ['web seeds', 'addWebSeeds', <WebSeedsSection key="WebSeedsSection" hash="h" />, 'https://a.example/', 'https://b.example/'],
  ['plugins', 'installSearchPlugin', <SearchPluginsDialog key="SearchPluginsDialog" open onOpenChange={() => undefined} />, 'https://a.example/p.py', 'https://b.example/p.py'],
]

it.each(forms)('keeps what was typed while the %s were sent', async (_name, method, page, first, second) => {
  let answer = (_value: unknown) => {}
  const send = vi.spyOn(qbitClient, method).mockImplementation((() => new Promise(resolve => { answer = resolve })) as never)
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false, retry: false } } })
  render(<QueryClientProvider client={client}>{page}</QueryClientProvider>)
  const box = document.querySelector<HTMLTextAreaElement | HTMLInputElement>('form textarea, form input')!
  const add = async (text: string, then?: string) => {
    fireEvent.change(box, { target: { value: text } })
    const before = send.mock.calls.length
    fireEvent.submit(box.closest('form')!)
    await waitFor(() => expect(send).toHaveBeenCalledTimes(before + 1))
    if (then) fireEvent.change(box, { target: { value: then } })
    await act(async () => { answer({}); await new Promise(resolve => setTimeout(resolve, 50)) })
  }
  await add(first, second)
  expect(box).toHaveValue(second)
  await add(second)
  expect(box).toHaveValue('')
})
