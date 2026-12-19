import { afterEach, expect, it, vi } from 'vitest'
import { qbitClient } from './api'

afterEach(() => vi.unstubAllGlobals())

it.each(['parseMetadata', 'addTorrents'] as const)('%s sends a fresh copy of each file with its original name', async (action) => {
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json([]))
  vi.stubGlobal('fetch', fetch)
  const files = ['one.torrent', 'two.torrent'].map((name, i) =>
    new File([new Uint8Array([0, i, 255])], name))
  const reads = files.map(file => vi.spyOn(file, 'arrayBuffer'))

  if (action === 'parseMetadata') await qbitClient.parseMetadata(files)
  else await qbitClient.addTorrents({ stopped: 'true' }, files)

  const [url, init] = fetch.mock.calls[0]
  expect(url).toBe(`api/v2/torrents/${action === 'parseMetadata' ? 'parseMetadata' : 'add'}`)
  const form = init.body as FormData
  if (action === 'addTorrents') expect(form.get('stopped')).toBe('true')
  const sent = form.getAll('torrents') as File[]
  expect(sent.map(file => file.name)).toEqual(files.map(file => file.name))
  for (const [i, file] of sent.entries()) {
    expect(reads[i]).toHaveBeenCalledOnce()
    expect(await file.bytes()).toEqual(new Uint8Array([0, i, 255]))
  }
})
