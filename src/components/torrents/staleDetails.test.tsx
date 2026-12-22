// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { qbitClient } from '@/lib/api'
import { setIncognito } from '@/lib/incognito'
import type { Torrent } from '@/types'
import { TorrentActions } from './TorrentActions'

// The details stay open while the torrent is changed elsewhere: from the menus, by qBittorrent, or
// on another device. What nobody typed in has to follow, or saving puts the old values back.
const addTags = vi.spyOn(qbitClient, 'addTags')
const removeTags = vi.spyOn(qbitClient, 'removeTags')
const setShareLimits = vi.spyOn(qbitClient, 'setShareLimits')

const torrent = {
  hash: 'h', name: 'debian.iso', comment: 'old', state: 'uploading', tags: 'a', save_path: '/data', download_path: '', priority: 0, dl_limit: 0, up_limit: 0,
  ratio_limit: -2, seeding_time_limit: -2, inactive_seeding_time_limit: -2, share_limit_action: 'Default', share_limits_mode: 'Default',
} as unknown as Torrent

const show = (first: Partial<Torrent> = {}) => {
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } })
  const view = (changes: Partial<Torrent>) => <QueryClientProvider client={client}><TorrentActions torrent={{ ...torrent, ...changes }} /></QueryClientProvider>
  const { rerender } = render(view(first))
  return (changes: Partial<Torrent>) => rerender(view(changes))
}
const field = (label: string | RegExp) => screen.getByLabelText(label)
const type = (label: string | RegExp, value: string) => fireEvent.change(field(label), { target: { value } })
const save = (label: string | RegExp) => fireEvent.submit(field(label).closest('form')!)

beforeEach(() => {
  for (const spy of [addTags, removeTags, setShareLimits]) spy.mockReset().mockResolvedValue(undefined)
})
afterEach(() => act(() => setIncognito(false)))

it('shows what was changed elsewhere in every field nobody typed in', () => {
  const change = show()
  change({ name: 'new.iso', comment: 'new', tags: 'a, b', save_path: '/new', download_path: '/part', dl_limit: 2048, up_limit: 1024 })
  expect(field('Name')).toHaveValue('new.iso')
  expect(field(/^Comment/)).toHaveValue('new')
  expect(field(/^Tags/)).toHaveValue('a, b')
  expect(field('Move files to')).toHaveValue('/new')
  expect(field(/^Folder for incomplete files/)).toHaveValue('/part')
  expect(field(/^Download limit/)).toHaveValue(2)
  expect(field(/^Upload limit/)).toHaveValue(1)
})

it('keeps what is being typed', () => {
  const change = show()
  type('Name', 'mine.iso')
  change({ name: 'new.iso' })
  expect(field('Name')).toHaveValue('mine.iso')
})

it('takes off only the tags taken off here, not one added elsewhere meanwhile', async () => {
  const change = show()
  type(/^Tags/, 'c')
  change({ tags: 'a, b' })
  save(/^Tags/)
  await waitFor(() => expect(addTags).toHaveBeenCalledWith(['h'], ['c']))
  await waitFor(() => expect(removeTags).toHaveBeenCalledWith(['h'], ['a']))
})

it('follows again once saved', async () => {
  const change = show()
  type(/^Tags/, 'a,c')
  save(/^Tags/)
  await waitFor(() => expect(addTags).toHaveBeenCalled())
  change({ tags: 'a, c' })
  await waitFor(() => expect(field(/^Tags/)).toHaveValue('a, c'))
  change({ tags: 'a' })
  expect(field(/^Tags/)).toHaveValue('a')
})

it('keeps seeding limits set elsewhere, such as by Delete later', async () => {
  const change = show()
  change({ ratio_limit: 2, seeding_time_limit: -1, inactive_seeding_time_limit: -1, share_limit_action: 'Remove', share_limits_mode: 'MatchAny' })
  expect(field('Seeding limits')).toHaveValue('custom')
  expect(field('Ratio')).toHaveValue(2)
  save('Seeding limits')
  await waitFor(() => expect(setShareLimits).toHaveBeenCalledWith(['h'], expect.objectContaining({ ratioLimit: 2, shareLimitAction: 'Remove' })))
})

it('has the real name back after incognito mode, not its stand-in', () => {
  act(() => setIncognito(true))
  const change = show({ name: 'stand-in' })
  act(() => setIncognito(false))
  change({ name: 'debian.iso' })
  expect(field('Name')).toHaveValue('debian.iso')
})

it('leaves the folder for incomplete files alone while qBittorrent manages the torrent, as it would ignore a change', () => {
  const folder = /^Folder for incomplete files/
  const change = show()
  expect(field(folder)).toBeEnabled()
  change({ auto_tmm: true })
  expect(field(folder)).toBeDisabled()
  expect(field(folder)).toHaveAttribute('title', expect.stringContaining('from its category'))
})
