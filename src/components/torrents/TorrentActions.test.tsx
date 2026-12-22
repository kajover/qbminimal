// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, expect, it } from 'vitest'
import { setIncognito } from '@/lib/incognito'
import type { Torrent } from '@/types'
import { TorrentActions } from './TorrentActions'

afterEach(() => act(() => setIncognito(false)))

const torrent = { hash: 'h', name: 'debian.iso', comment: '', state: 'uploading', tags: '', save_path: '/data', priority: 0, dl_limit: 0, up_limit: 0 } as unknown as Torrent
const renderActions = () => {
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } })
  render(<QueryClientProvider client={client}><TorrentActions torrent={torrent} /></QueryClientProvider>)
}

it('offers the name and comment to change', () => {
  renderActions()
  expect(screen.getByLabelText('Name')).toBeEnabled()
  expect(screen.getByLabelText(/^Comment/)).toBeInTheDocument()
})

it('changes neither in incognito mode, where both are stand-ins', () => {
  setIncognito(true)
  renderActions()
  expect(screen.getByLabelText('Name')).toBeDisabled()
  expect(screen.queryByLabelText(/^Comment/)).toBeNull()
})
