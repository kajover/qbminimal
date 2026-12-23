import { describe, expect, it } from 'vitest'

const catalogs = import.meta.glob<Record<string, string>>('./locales/*.json', { eager: true, import: 'default' })

// qBittorrent's own translations carry its menus' key letters, as in "参照(B)", and the colons of its
// labels. Taken over here, both show where they mean nothing.
describe.each(Object.entries(catalogs))('%s', (path, catalog) => {
  it('has no key letters or stray colons left over from qBittorrent', () => {
    const letters = Object.entries(catalog).filter(([english, text]) => /[（(][A-Z][)）]$/.test(text) && !english.endsWith(')'))
    const colons = path.includes('/zh-') ? Object.entries(catalog).filter(([english, text]) => /[:：]\s*$/.test(text) && !/:\s*$/.test(english)) : []
    expect([...letters, ...colons]).toEqual([])
  })

  it('tells a stalled torrent from a stopped one, and a broken tracker', () => {
    expect(catalog.Stalled).not.toBe(catalog.Stopped)
    expect(catalog['Not working']).not.toBe(catalog.Stopped)
  })
})
