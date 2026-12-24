import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ApiClient } from '@/lib/api'
import type { Torrent } from '@/types'
import { forgetPredictions, keepPredictions, setPredictionCache, withPredictions } from './predictedChanges'

const torrent = (hash: string, fields: Partial<Torrent> = {}) => ({ hash, name: hash, state: 'uploading', progress: 1, dlspeed: 0, upspeed: 5, category: '', tags: 'b', seq_dl: false, ...fields }) as Torrent

function setup(fail = false) {
  let torrents: Record<string, Torrent> = { a: torrent('a'), b: torrent('b', { state: 'downloading', progress: 0.5 }) }
  setPredictionCache({ read: () => torrents, write: change => { torrents = change(torrents) } })
  let finish!: () => void
  const answer = () => new Promise<void>((resolve, reject) => { finish = () => (fail ? reject(new Error('refused')) : resolve()) })
  const client = withPredictions({ pauseTorrents: vi.fn(answer), deleteTorrents: vi.fn(answer), addTags: vi.fn(answer), getAppVersion: vi.fn(async () => '5.1') } as unknown as ApiClient)
  return { client, list: () => torrents, finish: () => finish() }
}

afterEach(() => {
  setPredictionCache(null)
  forgetPredictions()
})

describe('predicted changes', () => {
  it('shows a stop at once and keeps it when qBittorrent agrees', async () => {
    const { client, list, finish } = setup()
    const done = client.pauseTorrents(['a', 'b'])
    expect(list().a).toMatchObject({ state: 'stoppedUP', upspeed: 0 })
    expect(list().b.state).toBe('stoppedDL')
    finish()
    await done
    expect(list().a.state).toBe('stoppedUP')
  })

  it('puts the old values back when qBittorrent refuses', async () => {
    const { client, list, finish } = setup(true)
    const done = client.pauseTorrents(['a'])
    finish()
    await expect(done).rejects.toThrow('refused')
    expect(list().a).toMatchObject({ state: 'uploading', upspeed: 5 })
  })

  it('puts the first values back when two changes on top of each other are refused', async () => {
    const { list } = setup()
    const refuse: (() => void)[] = []
    const client = withPredictions({ setCategory: () => new Promise((_, reject) => { refuse.push(() => reject(new Error('refused'))) }) } as unknown as ApiClient)
    const both = [client.setCategory(['a'], 'x'), client.setCategory(['a'], 'y')]
    refuse[0]()
    await expect(both[0]).rejects.toThrow()
    expect(list().a.category).toBe('y')
    refuse[1]()
    await expect(both[1]).rejects.toThrow()
    expect(list().a.category).toBe('')
  })

  it('keeps the newest of two actions when the older one is answered last', async () => {
    const { list } = setup()
    const answer: (() => void)[] = []
    const send = () => new Promise<void>((resolve) => { answer.push(resolve) })
    const client = withPredictions({ setCategory: send, setAutoManagement: send } as unknown as ApiClient)
    const older = client.setCategory(['a', 'b'], 'x')
    const newer = client.setCategory(['a'], '')
    answer[1]()
    await newer
    // qBittorrent sends nothing for a: its category is as before both.
    const refresh = (askedAt: number) => { const next = keepPredictions({ ...list() }, askedAt, {}); setPredictionCache({ read: () => next, write: () => undefined }); return next }
    let shown = refresh(performance.now() + 10_000)
    expect(shown.a.category).toBe('')
    expect(shown.b.category).toBe('x')
    answer[0]()
    await older
    shown = keepPredictions(shown, performance.now() + 10_000, {})
    expect(shown.a.category).toBe('')
  })

  it('takes deleted torrents from the list, and brings them back on a refusal', async () => {
    const { client, list, finish } = setup(true)
    const done = client.deleteTorrents(['a'])
    expect(list().a).toBeUndefined()
    finish()
    await expect(done).rejects.toThrow()
    expect(list().a?.hash).toBe('a')
  })

  it('lays a prediction over a refresh asked for before qBittorrent answered', async () => {
    const { client, finish } = setup()
    const askedAt = performance.now()
    const done = client.addTags(['a'], ['a-tag'])
    // A refresh that left before the action: its old tags give way to the prediction.
    expect(keepPredictions({ a: torrent('a', { tags: 'b' }) }, askedAt, {}).a.tags).toBe('a-tag, b')
    finish()
    await done
    // One asked for well after the answer is qBittorrent's word, and lets the prediction go.
    expect(keepPredictions({ a: torrent('a', { tags: 'b' }) }, performance.now() + 1000, {}).a.tags).toBe('b')
    expect(keepPredictions({ a: torrent('a', { tags: 'b' }) }, 0, {}).a.tags).toBe('b')
  })

  it('keeps what qBittorrent sent while a prediction was held, as it never sends it again', async () => {
    const { client, finish } = setup()
    const done = client.pauseTorrents(['a'])
    finish()
    await done
    // Sent just after the answer: held under the prediction for now.
    expect(keepPredictions({ a: torrent('a', { state: 'pausedUP' }) }, performance.now(), { a: { state: 'pausedUP' } }).a.state).toBe('stoppedUP')
    // The next refresh brings no state, as it hasn't changed; the one sent before is put in.
    expect(keepPredictions({ a: torrent('a', { state: 'stoppedUP' }) }, performance.now() + 1000, {}).a.state).toBe('pausedUP')
  })

  it('predicts no status for an errored torrent, which qBittorrent keeps reporting as one', () => {
    const { client, list } = setup()
    list().a = torrent('a', { state: 'error' })
    void client.pauseTorrents(['a'])
    expect(list().a.state).toBe('error')
  })

  it('takes the F away when force start is turned off', async () => {
    const { list } = setup()
    const client = withPredictions({ setForceStart: vi.fn(async () => undefined) } as unknown as ApiClient)
    // On and off before qBittorrent reported it: it sends no state, as none changed.
    await client.setForceStart(['a', 'b'], true)
    expect([list().a.state, list().b.state]).toEqual(['forcedUP', 'forcedDL'])
    await client.setForceStart(['a', 'b'], false)
    expect(list().a).toMatchObject({ state: 'uploading', force_start: false })
    expect(list().b.state).toBe('downloading')
    // Reported long ago: by its speed until qBittorrent says more.
    forgetPredictions()
    Object.assign(list(), { c: torrent('c', { state: 'forcedUP', upspeed: 0 }), d: torrent('d', { state: 'forcedMetaDL', progress: 0 }), e: torrent('e', { state: 'error' }) })
    await client.setForceStart(['c', 'd', 'e'], false)
    expect([list().c.state, list().d.state, list().e.state]).toEqual(['stalledUP', 'metaDL', 'error'])
  })

  it('predicts nothing when the tags don\'t change', () => {
    const { client, list } = setup()
    list().a = torrent('a', { tags: 'z, b' })
    void client.addTags(['a'], ['b'])
    expect(list().a.tags).toBe('z, b')
  })

  it('brings back a torrent whose delete is refused with what qBittorrent sent meanwhile', async () => {
    const { client, list, finish } = setup(true)
    const done = client.deleteTorrents(['a'])
    keepPredictions({ ...list() }, performance.now(), { a: { progress: 0.75 } })
    finish()
    await expect(done).rejects.toThrow()
    expect(list().a.progress).toBe(0.75)
  })

  it('passes other calls through unchanged', async () => {
    const { client } = setup()
    expect(await client.getAppVersion()).toBe('5.1')
  })
})
