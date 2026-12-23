import { describe, expect, it } from 'vitest'
import { applyMainDataUpdate, dropIncomplete, refreshEvery, totalSpeeds, type MainData, shareMainData } from './mainData'

const first = applyMainDataUpdate(null, {
  rid: 1,
  full_update: true,
  torrents: { a: { name: 'A', progress: 0.5, dlspeed: 10 }, b: { name: 'B', progress: 1 } },
  server_state: { dht_nodes: 5, free_space_on_disk: 100 },
})

describe('applyMainDataUpdate', () => {
  it('starts from a full update and adds each torrent\'s hash', () => {
    expect(first.rid).toBe(1)
    expect(first.torrents.a).toMatchObject({ hash: 'a', name: 'A', progress: 0.5 })
    expect(first.serverState).toEqual({ dht_nodes: 5, free_space_on_disk: 100 })
  })

  it('merges only the changed fields', () => {
    const next = applyMainDataUpdate(first, { rid: 2, torrents: { a: { progress: 0.6 } }, server_state: { dht_nodes: 7 } })
    expect(next.torrents.a).toMatchObject({ name: 'A', progress: 0.6, dlspeed: 10 })
    expect(next.torrents.b).toBe(first.torrents.b)
    expect(next.serverState).toEqual({ dht_nodes: 7, free_space_on_disk: 100 })
  })

  it('adds new torrents and drops removed ones', () => {
    const next = applyMainDataUpdate(first, { rid: 2, torrents: { c: { name: 'C' } }, torrents_removed: ['b'] })
    expect(Object.keys(next.torrents).sort()).toEqual(['a', 'c'])
  })

  it('replaces everything on a later full update', () => {
    const next = applyMainDataUpdate(first, { rid: 9, full_update: true, torrents: { c: { name: 'C' } }, server_state: { dht_nodes: 1 } })
    expect(Object.keys(next.torrents)).toEqual(['c'])
    expect(next.serverState).toEqual({ dht_nodes: 1 })
  })

  it('keeps the tracker map up to date', () => {
    const withTrackers = applyMainDataUpdate(first, { rid: 2, trackers: { 'udp://t.test': ['a'], 'udp://u.test': ['a', 'b'] } })
    expect(withTrackers.trackers).toEqual({ 'udp://t.test': ['a'], 'udp://u.test': ['a', 'b'] })
    const next = applyMainDataUpdate(withTrackers, { rid: 3, trackers: { 'udp://u.test': ['b'] }, trackers_removed: ['udp://t.test'] })
    expect(next.trackers).toEqual({ 'udp://u.test': ['b'] })
  })

  it('leaves out a torrent sent without its details and asks for everything next', () => {
    const update = { rid: 2, torrents: { a: { progress: 0.7 }, c: {} } }
    const next = dropIncomplete(applyMainDataUpdate(first, update), update)
    expect(Object.keys(next.torrents).sort()).toEqual(['a', 'b'])
    expect(next.torrents.a.progress).toBe(0.7)
    expect(next.rid).toBe(0)
    const full = { rid: 3, full_update: true, torrents: { a: { name: 'A' }, c: { name: 'C' } } }
    const after = applyMainDataUpdate(next, full)
    expect(dropIncomplete(after, full)).toBe(after)
    expect(after.torrents.c.name).toBe('C')
  })

  it('does not change the previous state', () => {
    const before: MainData = JSON.parse(JSON.stringify(first))
    applyMainDataUpdate(first, { rid: 2, torrents: { a: { progress: 1 } }, torrents_removed: ['b'] })
    expect(first).toEqual(before)
  })

  it('adds up the torrents\' speeds for the global speeds', () => {
    const torrents = { a: { dlspeed: 1000, upspeed: 20 }, b: { dlspeed: 500, upspeed: 0 }, c: {} } as unknown as MainData['torrents']
    expect(totalSpeeds(torrents)).toEqual({ down: 1500, up: 20 })
    expect(totalSpeeds({})).toEqual({ down: 0, up: 0 })
  })
})

it('asks for news as often as qBittorrent refreshes itself, at most twice a second', () => {
  const every = (refresh_interval?: number) => refreshEvery({ ...first, serverState: { ...first.serverState, refresh_interval } })
  expect(refreshEvery(undefined)).toBe(1500)
  expect(every()).toBe(1500)
  expect(every(3000)).toBe(3000)
  expect(every(100)).toBe(500)
})

it('keeps what a refresh did not change, so it is not sorted or drawn again', () => {
  const first = applyMainDataUpdate(null, { rid: 1, full_update: true, torrents: { a: { name: 'a' }, b: { name: 'b' } }, server_state: { dl_info_speed: 1 } } as never)
  const idle = shareMainData(first, applyMainDataUpdate(first, { rid: 2 } as never)) as typeof first
  expect([idle.rid, idle.torrents === first.torrents, idle.serverState === first.serverState]).toEqual([2, true, true])
  const changed = shareMainData(first, applyMainDataUpdate(first, { rid: 2, torrents: { b: { name: 'c' } } } as never)) as typeof first
  expect([changed.torrents.a === first.torrents.a, changed.torrents.b.name, changed.serverState === first.serverState]).toEqual([true, 'c', true])
  const list = Object.values(first.torrents)
  expect(shareMainData(list, [...list])).toBe(list)
  expect(shareMainData(list, list.slice(1))).toHaveLength(1)
})
