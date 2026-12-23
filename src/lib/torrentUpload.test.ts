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

it('gives files of the same name their own, as qBittorrent keeps only the last of each', async () => {
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json([]))
  vi.stubGlobal('fetch', fetch)
  // qBittorrent reads a name up to its first semicolon.
  await qbitClient.addTorrents({}, ['a.torrent', 'a.torrent', '2-a.torrent', 'x; a.torrent', 'x; b.torrent'].map(name => new File(['x'], name)))
  const sent = ((fetch.mock.calls[0][1].body as FormData).getAll('torrents') as File[]).map(file => file.name.split(';')[0])
  expect(new Set(sent).size).toBe(5)
})
