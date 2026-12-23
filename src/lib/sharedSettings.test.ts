// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadSharedSettings, sendSettings, setSharing, type SettingsStore } from './sharedSettings'
import { readStored, writeStored } from './storage'
import { parseFilterViews } from './filterViews'

// qBittorrent's side: one object, each key replaced on its own.
const server = () => {
  const data: Record<string, unknown> = {}
  const store: SettingsStore & { data: typeof data; down: boolean } = {
    data, down: false,
    loadClientData: vi.fn(async (keys: string[]) => (store.down ? null : Object.fromEntries(keys.filter(key => key in data).map(key => [key, data[key]])))),
    storeClientData: vi.fn(async (change: Record<string, unknown>) => { if (!store.down) Object.assign(data, change); return !store.down }),
  }
  return store
}
const settle = () => vi.advanceTimersByTimeAsync(2000)

beforeEach(() => { vi.useFakeTimers(); localStorage.clear() })
afterEach(async () => { await settle(); vi.useRealTimers(); localStorage.clear() })

it('passes this browser\'s settings on when qBittorrent has none', async () => {
  writeStored('theme', 'dark')
  const store = server()
  expect(await loadSharedSettings(store)).toBe(false)
  await settle()
  expect(store.data).toEqual({ 'qbminimal.desktop.theme': 'dark' })
})

it('takes what other browsers chose, defaults too, and leaves the phones\' alone', async () => {
  writeStored('qbminimal.textSize', 'large')
  await settle()
  localStorage.removeItem('qbminimal.unsentSettings')
  const store = server()
  Object.assign(store.data, { 'qbminimal.desktop.theme': 'dark', 'qbminimal.desktop.textSize': false, 'qbminimal.phone.theme': 'light' })
  expect(await loadSharedSettings(store)).toBe(true)
  expect(readStored('theme')).toBe('dark')
  expect(readStored('qbminimal.textSize')).toBeNull()
  await settle()
  expect(store.storeClientData).not.toHaveBeenCalled()
})

it('sends only what changed, and a choice taken back as the default', async () => {
  const store = server()
  await loadSharedSettings(store)
  writeStored('theme', 'dark')
  writeStored('qbminimal.incognito', 'on')
  await settle()
  expect(store.storeClientData).toHaveBeenLastCalledWith({ 'qbminimal.desktop.theme': 'dark' })
  writeStored('theme', null)
  await settle()
  expect(store.data).toEqual({ 'qbminimal.desktop.theme': false })
  const calls = vi.mocked(store.storeClientData).mock.calls.length
  writeStored('theme', null)
  await settle()
  expect(store.storeClientData).toHaveBeenCalledTimes(calls)
})

it('keeps a change made while qBittorrent was away, and sends it later', async () => {
  const store = server()
  store.data['qbminimal.desktop.theme'] = 'light'
  await loadSharedSettings(store)
  store.down = true
  writeStored('theme', 'dark')
  await settle()
  store.down = false
  await loadSharedSettings(store)
  await settle()
  expect(readStored('theme')).toBe('dark')
  expect(store.data['qbminimal.desktop.theme']).toBe('dark')
})

it('does nothing when switched off, when qBittorrent is too old, or when the answer comes too late', async () => {
  const store = server()
  store.data['qbminimal.desktop.theme'] = 'dark'
  setSharing(false)
  await loadSharedSettings(store)
  expect(store.loadClientData).not.toHaveBeenCalled()
  setSharing(true)
  expect(await loadSharedSettings(store, () => false)).toBe(false)
  store.down = true
  expect(await loadSharedSettings(store)).toBe(false)
  expect(readStored('theme')).toBeNull()
  await sendSettings()
})

it('adds its own saved views when it first takes part, and follows the shared ones after that', async () => {
  const view = (name: string) => ({ id: name, name, filters: { name: '', statuses: ['seeding'], categories: [], tags: [], trackers: [], columns: {} } })
  const names = (raw: unknown) => parseFilterViews(raw as string).map(v => v.name)
  const store = server()
  store.data['qbminimal.desktop.filterViews'] = JSON.stringify([view('Shared'), view('Both')])
  writeStored('qbminimal.filterViews', JSON.stringify([view('Both'), view('Mine')]))
  await settle()
  localStorage.removeItem('qbminimal.unsentSettings')
  await loadSharedSettings(store)
  await settle()
  expect(names(readStored('qbminimal.filterViews'))).toEqual(['Shared', 'Both', 'Mine'])
  expect(names(store.data['qbminimal.desktop.filterViews'])).toEqual(['Shared', 'Both', 'Mine'])
  // Deleted in another browser: gone here too.
  store.data['qbminimal.desktop.filterViews'] = JSON.stringify([view('Shared')])
  await loadSharedSettings(store)
  expect(names(readStored('qbminimal.filterViews'))).toEqual(['Shared'])
})

it('keeps views another open browser saved or deleted meanwhile', async () => {
  const key = 'qbminimal.desktop.filterViews'
  const list = (...names: string[]) => JSON.stringify(parseFilterViews(JSON.stringify(names.map(name => ({ name, filters: {} })))))
  const names = (raw: unknown) => parseFilterViews(typeof raw === 'string' ? raw : null).map(view => view.name)
  const store = server()
  store.data[key] = list('one', 'two', 'three')
  await loadSharedSettings(store)
  await settle()
  // The other browser adds one and deletes one; this one, not knowing, does the same.
  store.data[key] = list('two', 'three', 'theirs')
  writeStored('qbminimal.filterViews', list('one', 'three', 'mine'))
  await settle()
  expect(names(store.data[key])).toEqual(['three', 'theirs', 'mine'])
  expect(names(readStored('qbminimal.filterViews'))).toEqual(['three', 'theirs', 'mine'])
  writeStored('qbminimal.filterViews', list('theirs', 'mine'))
  await settle()
  expect(names(store.data[key])).toEqual(['theirs', 'mine'])
})

describe('merging saved views', () => {
  const key = 'qbminimal.desktop.filterViews'
  const list = (...names: string[]) => JSON.stringify(parseFilterViews(JSON.stringify(names.map(name => ({ name, filters: {} })))))
  const names = (raw: unknown) => parseFilterViews(typeof raw === 'string' ? raw : null).map(view => view.name)
  const synced = async (...views: string[]) => {
    const store = server()
    store.data[key] = list(...views)
    await loadSharedSettings(store)
    await settle()
    return store
  }

  it('passes them on again when qBittorrent has lost them', async () => {
    const store = await synced('one', 'two')
    delete store.data[key]
    await loadSharedSettings(store)
    await settle()
    expect(names(store.data[key])).toEqual(['one', 'two'])
    expect(names(readStored('qbminimal.filterViews'))).toEqual(['one', 'two'])
  })

  it('keeps their order when only this browser changed them', async () => {
    const store = await synced('one', 'two')
    writeStored('qbminimal.filterViews', list('renamed', 'two'))
    await settle()
    expect(names(store.data[key])).toEqual(['renamed', 'two'])
  })

  it('does not bring back a view deleted elsewhere after sending failed', async () => {
    const store = await synced('one')
    store.data[key] = list('one', 'theirs')
    vi.mocked(store.storeClientData).mockResolvedValueOnce(false)
    writeStored('qbminimal.filterViews', list('one', 'mine'))
    await settle()
    store.data[key] = list('one')
    await sendSettings()
    expect(names(store.data[key])).toEqual(['one', 'mine'])
  })
})
