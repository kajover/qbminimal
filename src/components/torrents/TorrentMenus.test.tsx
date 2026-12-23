// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ComponentProps } from 'react'
import { expect, it } from 'vitest'
import { TorrentContextMenu } from './TorrentMenus'

it('does not come back for another torrent after its own left the list', () => {
  const client = new QueryClient()
  const menu = (torrents: unknown[]) => (
    <QueryClientProvider client={client}>
      <TorrentContextMenu {...{ torrents, groups: [] } as unknown as Omit<ComponentProps<typeof TorrentContextMenu>, 'children'>}><div>rows</div></TorrentContextMenu>
    </QueryClientProvider>
  )
  const torrent = (hash: string) => ({ hash, name: hash, state: 'downloading', progress: 0.5, tags: '', category: '' })
  const { rerender } = render(menu([torrent('a')]))
  fireEvent.contextMenu(screen.getByText('rows'))
  expect(screen.getByRole('menu')).toBeInTheDocument()
  rerender(menu([]))
  expect(screen.queryByRole('menu')).toBeNull()
  rerender(menu([torrent('b')]))
  expect(screen.queryByRole('menu')).toBeNull()
  fireEvent.contextMenu(screen.getByText('rows'))
  expect(screen.getByRole('menu')).toBeInTheDocument()
})
