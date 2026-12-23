import { afterEach, describe, expect, it } from 'vitest'
import { perLanguage, setCatalogForTests, t } from '@/i18n'
import { getColumn, TORRENT_FILTER_COLUMNS } from '@/lib/torrentColumns'
import { PREFERENCE_SECTIONS } from '@/lib/preferences'
import { MAIN_PAGES } from '@/components/navigation'

describe('a change of language without reloading', () => {
  afterEach(() => setCatalogForTests({}, 'en'))

  it('reaches text built when its module loaded', () => {
    setCatalogForTests({ Size: 'Größe', Behavior: 'Verhalten', Torrents: 'Torrents (de)', 'Log performance warnings': 'Leistungswarnungen' })
    expect(getColumn('size').label).toBe('Größe')
    expect(TORRENT_FILTER_COLUMNS.find(column => column.id === 'size')?.label).toBe('Größe')
    expect(PREFERENCE_SECTIONS[0].title).toBe('Verhalten')
    expect(PREFERENCE_SECTIONS[0].groups[0].prefs[1].label).toBe('Leistungswarnungen')
    expect(MAIN_PAGES[0].label).toBe('Torrents (de)')
    setCatalogForTests({}, 'en')
    expect(getColumn('size').label).toBe('Size')
  })

  it('builds a list again for each language, and only then', () => {
    let builds = 0
    const list = perLanguage(() => { builds++; return [t('Size')] })
    setCatalogForTests({ Size: 'Taille' }, 'fr')
    expect(list()).toEqual(['Taille'])
    expect(list()).toBe(list())
    setCatalogForTests({ Size: 'Größe' })
    expect(list()).toEqual(['Größe'])
    expect(builds).toBe(2)
  })
})

describe('the settings', () => {
  afterEach(() => setCatalogForTests({}, 'en'))

  // Units, protocols and names that read the same in every language.
  const SAME = new Set(['KiB', 'KiB/s', 'MiB', 'ms', '%', 'SOCKS4', 'SOCKS5', 'HTTP', 'NO-IP', 'TCP', 'μTP', 'I2P', 'RSS', 'qBittorrent', 'libtorrent', 'pread/pwrite'])

  it('has every label, unit, choice and hint translated', () => {
    // Every text looked up in this catalog comes back marked.
    setCatalogForTests(new Proxy({}, { get: (_, key) => `<${String(key)}>` }))
    const texts = PREFERENCE_SECTIONS.flatMap(section => [section.title, ...section.groups.flatMap(group => [
      group.title,
      ...group.prefs.flatMap(pref => [pref.label, pref.unit, pref.help, ...(pref.options ?? []).map(option => option.label)]),
    ])])
    expect(texts.filter(text => text && !text.startsWith('<') && !SAME.has(text))).toEqual([])
  })
})
