import { afterEach, describe, expect, it, vi } from 'vitest'

const { demoClient } = await import('./demoClient')
const all = { normal: true, info: true, warning: true, critical: true }

describe('demo log', () => {
  afterEach(() => { vi.useRealTimers() })

  // As qBittorrent: each entry is written in the language set at that moment, so a change shows in
  // the entries that follow and the earlier ones stay as they were.
  it('writes the entries after a change of language in that language', async () => {
    expect((await demoClient.getPreferences() as Record<string, unknown>).locale).toBe('en')
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 60_000 })
    await demoClient.setPreferences({ locale: 'de' })
    const changed = Date.now() / 1000
    vi.setSystemTime(Date.now() + 120_000)

    const logs = await demoClient.getLogs(all)
    const before = logs.filter(entry => entry.timestamp < changed)
    const after = logs.filter(entry => entry.timestamp > changed)
    expect(before.length).toBeGreaterThan(0)
    expect(after.length).toBeGreaterThan(3)
    // German puts its own quotes around names, and ON reads EIN.
    expect(before.some(entry => /„|: EIN/.test(entry.message))).toBe(false)
    expect(after.every(entry => !/: ON$|"/.test(entry.message))).toBe(true)
    expect(logs.some(entry => entry.message === 'Load qBittorrent translation successful. Locale: de.' || entry.message.includes('Locale: de'))).toBe(true)
  })
})

// Details and the selection go by the hash, so with a new one they would close on a rename.
it('keeps a torrent\'s hash when it is renamed, as qBittorrent does', async () => {
  const [first] = await demoClient.getTorrentsInfo()
  await demoClient.renameTorrent(first.hash, 'renamed')
  await demoClient.renameTorrent(first.hash, 'renamed again')
  expect((await demoClient.getTorrentsInfo()).find(torrent => torrent.hash === first.hash)?.name).toBe('renamed again')
  await demoClient.renameTorrent(first.hash, first.name)
})

// The demo says "Added", "Tag created" and so on, so the change has to show.
describe('what the demo keeps', () => {
  const names = async () => (await demoClient.getTorrentsInfo()).map(torrent => torrent.name)

  it('adds a search result, an article and a magnet link by their names', async () => {
    const { results } = await demoClient.getSearchResults(1)
    const hit = results[0]
    await demoClient.deleteTorrents((await demoClient.getTorrentsInfo()).filter(torrent => torrent.name === hit.fileName).map(torrent => torrent.hash))
    expect(await names()).not.toContain(hit.fileName)
    await demoClient.downloadSearchTorrent(hit.fileUrl)
    expect(await names()).toContain(hit.fileName)
    const article = Object.values((await demoClient.getRSS()).articles).flat()[0]
    await demoClient.addTorrentUrl(article.torrentUrl!)
    await demoClient.addTorrentUrl(`magnet:?xt=urn:btih:${'a'.repeat(40)}&dn=Some+name`)
    expect(await names()).toEqual(expect.arrayContaining([article.title, 'Some name']))
  })

  it('lists a new tag until it is deleted', async () => {
    await demoClient.createTags(['brand new'])
    expect(await demoClient.getTags()).toContain('brand new')
    await demoClient.deleteTags(['brand new'])
    expect(await demoClient.getTags()).not.toContain('brand new')
  })

  it('marks one article, then a whole feed, as read', async () => {
    const { feeds: [feed], articles } = await demoClient.getRSS()
    const unread = articles[feed.uid].filter(article => !article.isRead)
    await demoClient.markAsRead(feed.path, unread[0].id)
    expect((await demoClient.getRSS()).feeds[0].unreadCount).toBe(unread.length - 1)
    await demoClient.markAsRead(feed.path)
    expect((await demoClient.getRSS()).feeds[0].unreadCount).toBe(0)
  })
})
