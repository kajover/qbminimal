import { describe, expect, it } from 'vitest'
import { choiceState, countFilterOptions, cycleChoice, excludeChoice, filterTorrents, parseTags, renameChoice, searchMatcher, type TorrentFilters, getTrackerHost, groupTrackersByHost, matchesTracker, NO_FILTERS, toggleChoice, TRACKERLESS, UNCATEGORIZED, UNTAGGED } from './torrentFilters'
import type { Torrent } from '@/types'

const torrent = (over: Partial<Torrent>) => ({ name: 'Ubuntu', state: 'downloading', progress: 0.5, dlspeed: 0, upspeed: 0, category: '', tags: '', ...over }) as Torrent
const names = (list: Torrent[], filters: Partial<TorrentFilters>, hosts?: Map<string, Set<string>>) => filterTorrents(list, { ...NO_FILTERS, ...filters }, hosts).map(t => t.name)

describe('filterTorrents', () => {
  const list = [
    torrent({ hash: 'u', name: 'Ubuntu ISO', state: 'stalledUP', progress: 1, category: 'linux', tags: 'iso, stable' }),
    torrent({ hash: 'f', name: 'Fedora', state: 'downloading', dlspeed: 10, category: 'linux' }),
    torrent({ name: 'Old', state: 'stoppedUP', progress: 1 }),
    torrent({ name: 'Broken', state: 'missingFiles' }),
  ]

  it('keeps everything without filters', () => expect(names(list, {})).toHaveLength(4))
  it('matches names regardless of case', () => expect(names(list, { name: ' ubuntu ' })).toEqual(['Ubuntu ISO']))
  it('searches categories, tags and tracker hosts too', () => {
    expect(names(list, { name: 'LINUX' })).toEqual(['Ubuntu ISO', 'Fedora'])
    expect(names(list, { name: 'stab' })).toEqual(['Ubuntu ISO'])
    expect(names(list, { name: 'example' }, new Map([['tracker.example.org', new Set(['f'])]]))).toEqual(['Fedora'])
  })
  it('groups seeding states', () => expect(names(list, { statuses: ['seeding'] })).toEqual(['Ubuntu ISO']))
  it('finds stopped torrents', () => expect(names(list, { statuses: ['stopped'] })).toEqual(['Old']))
  it('treats any finished torrent as completed', () => expect(names(list, { statuses: ['completed'] })).toEqual(['Ubuntu ISO', 'Old']))
  it('finds active torrents by speed', () => expect(names(list, { statuses: ['active'] })).toEqual(['Fedora']))
  it('finds errored torrents', () => expect(names(list, { statuses: ['errored'] })).toEqual(['Broken']))
  it('shows torrents matching any of several statuses', () => expect(names(list, { statuses: ['errored', 'active'] })).toEqual(['Fedora', 'Broken']))
  it('filters by category, and finds those without one', () => {
    expect(names(list, { categories: ['linux'] })).toEqual(['Ubuntu ISO', 'Fedora'])
    expect(names(list, { categories: [UNCATEGORIZED] })).toEqual(['Old', 'Broken'])
  })
  it('matches whole tags only, and finds untagged torrents', () => {
    expect(names(list, { tags: ['stable'] })).toEqual(['Ubuntu ISO'])
    expect(names(list, { tags: ['sta'] })).toEqual([])
    expect(names(list, { tags: [UNTAGGED, 'iso'] })).toHaveLength(4)
  })
  it('needs every list with choices to match', () => {
    expect(names(list, { categories: ['linux'], statuses: ['seeding'] })).toEqual(['Ubuntu ISO'])
    expect(names(list, { trackers: [TRACKERLESS] }, new Map([['t.test', new Set(['u'])]]))).toEqual(['Fedora', 'Old', 'Broken'])
  })
  it('toggles a choice in and out', () => {
    expect(toggleChoice(['a'], 'b')).toEqual(['a', 'b'])
    expect(toggleChoice(['a', 'b'], 'a')).toEqual(['b'])
  })
})

describe('excluded choices', () => {
  const list = [
    torrent({ name: 'Ubuntu', category: 'linux', tags: 'iso' }),
    torrent({ name: 'Movie', category: 'films', state: 'stalledDL' }),
    torrent({ name: 'Checked', state: 'checkingUP', has_tracker_error: true }),
  ]
  it('hides torrents matching an excluded choice', () => {
    expect(names(list, { excluded: { categories: ['linux'] } })).toEqual(['Movie', 'Checked'])
    expect(names(list, { excluded: { tags: ['iso'], statuses: ['stalled'] } })).toEqual(['Checked'])
  })
  it('combines with picked choices', () => expect(names(list, { statuses: ['downloading', 'stalledDownloading'], excluded: { categories: ['linux'] } })).toEqual(['Movie']))
  it('knows checking and tracker problems', () => {
    expect(names(list, { statuses: ['checking'] })).toEqual(['Checked'])
    expect(names(list, { statuses: ['trackerError'] })).toEqual(['Checked'])
    const problems = [torrent({ name: 'Down', has_other_announce_error: true }), torrent({ name: 'Slow', has_tracker_warning: true })]
    expect(names(problems, { statuses: ['otherError'] })).toEqual(['Down'])
    expect(names(problems, { statuses: ['trackerWarning'] })).toEqual(['Slow'])
  })
  it("matches each state to the statuses qBittorrent's filters do", () => {
    const statuses = (state: string) => (['downloading', 'seeding', 'completed', 'running', 'stopped', 'stalled', 'checking', 'errored'] as const)
      .filter(status => names([torrent({ name: 'x', state: state as Torrent['state'] })], { statuses: [status] }).length)
    expect(statuses('stoppedDL')).toEqual(['downloading', 'stopped'])
    expect(statuses('checkingDL')).toEqual(['downloading', 'running', 'checking'])
    expect(statuses('stoppedUP')).toEqual(['completed', 'stopped'])
    expect(statuses('checkingUP')).toEqual(['seeding', 'completed', 'running', 'checking'])
    expect(statuses('stalledUP')).toEqual(['seeding', 'completed', 'running', 'stalled'])
    expect(statuses('missingFiles')).toEqual(['running', 'errored'])
    expect(statuses('unknown')).toEqual(['running', 'errored'])
  })
  it('cycles a click between picked and neither, and a held click to excluded', () => {
    let filters = cycleChoice(NO_FILTERS, 'tags', 'iso')
    expect(choiceState(filters, 'tags', 'iso')).toBe('in')
    filters = excludeChoice(filters, 'tags', 'iso')
    expect(choiceState(filters, 'tags', 'iso')).toBe('out')
    expect(filters.tags).toEqual([])
    filters = cycleChoice(filters, 'tags', 'iso')
    expect(choiceState(filters, 'tags', 'iso')).toBeNull()
    expect(choiceState(cycleChoice(cycleChoice(NO_FILTERS, 'tags', 'iso'), 'tags', 'iso'), 'tags', 'iso')).toBeNull()
  })
})

describe('parseTags', () => {
  it('splits and trims', () => expect(parseTags('a, b ,,c')).toEqual(['a', 'b', 'c']))
  it('handles missing tags', () => expect(parseTags(undefined)).toEqual([]))
})

describe('tracker filter', () => {
  const hosts = groupTrackersByHost({
    'udp://tracker.a.test:80/announce': ['h1'],
    'https://tracker.a.test/announce': ['h2'],
    'udp://b.test:6969': ['h2'],
  })

  it('groups tracker URLs by host', () => {
    expect([...hosts.keys()].sort()).toEqual(['b.test', 'tracker.a.test'])
    expect([...hosts.get('tracker.a.test')!].sort()).toEqual(['h1', 'h2'])
  })

  it('matches torrents by host, and finds trackerless ones', () => {
    expect(matchesTracker('h1', 'tracker.a.test', hosts)).toBe(true)
    expect(matchesTracker('h1', 'b.test', hosts)).toBe(false)
    expect(matchesTracker('h3', TRACKERLESS, hosts)).toBe(true)
    expect(matchesTracker('h1', TRACKERLESS, hosts)).toBe(false)
    expect(matchesTracker('h1', '', hosts)).toBe(true)
  })

  it('keeps an unparsable tracker as it is', () => {
    expect(getTrackerHost('not a url')).toBe('not a url')
  })
})

describe('countFilterOptions', () => {
  it('counts each status, category, tag, and tracker on its own', () => {
    const list = [
      { hash: 'a', name: 'a', state: 'uploading', progress: 1, dlspeed: 0, upspeed: 5, category: 'Linux', tags: 'iso, stable' },
      { hash: 'b', name: 'b', state: 'stoppedDL', progress: 0.5, dlspeed: 0, upspeed: 0, category: '', tags: 'iso', has_tracker_error: true },
    ] as Torrent[]
    const counts = countFilterOptions(list, new Map([['tracker.example', new Set(['a'])]]))
    expect(counts.all).toBe(2)
    expect(counts.status.seeding).toBe(1)
    expect(counts.status.stopped).toBe(1)
    expect(counts.category).toEqual({ Linux: 1, [UNCATEGORIZED]: 1 })
    expect(counts.tag).toEqual({ iso: 2, stable: 1 })
    expect(counts.tracker).toEqual({ 'tracker.example': 1 })
    expect(counts.trackerless).toBe(1)
    expect(counts.status.trackerError).toBe(1)
  })
})

describe('searchMatcher', () => {
  const matches = (search: string, value: string) => searchMatcher(search)!(value)
  it('finds words across dots, underscores, dashes and brackets, in any order', () => {
    expect(matches('breaking bad', 'Breaking.Bad.S01E01.720p')).toBe(true)
    expect(matches('bad breaking', 'Breaking_Bad')).toBe(true)
    expect(matches('horriblesubs', '[HorribleSubs] Show - 01')).toBe(true)
    expect(matches('breaking good', 'Breaking.Bad')).toBe(false)
  })
  it('matches wildcard patterns against the whole value', () => {
    expect(matches('*.mkv', 'Sintel.2010.1080p.MKV')).toBe(true)
    expect(matches('*.mkv', 'Sintel.mkv.nfo')).toBe(false)
    expect(matches('*1080p*', 'Sintel.2010.1080p.mkv')).toBe(true)
    expect(matches('*S[0-9][0-9]E[0-9][0-9]*', 'Show.S01E02.mkv')).toBe(true)
    expect(matches('*S[0-9][0-9]E[0-9][0-9]*', 'Show.Season.1.mkv')).toBe(false)
    expect(matches('ubuntu-??.04*', 'ubuntu-24.04-desktop.iso')).toBe(true)
    expect(matches('*[!0-9].iso', 'archlinux.iso')).toBe(true)
  })
  it('treats regular expression characters in a pattern as plain text', () => {
    expect(matches('*(2008)*', 'Big Buck Bunny (2008) [4K]')).toBe(true)
    expect(matches('a+b*', 'aab')).toBe(false)
  })
  it('finds a name by itself when it has wildcard characters', () => {
    for (const name of ['What Is This? [1080p]', '[Group] Is It? - 01 [1080p].mkv', 'M*A*S*H [z-a]']) expect(matches(name, name)).toBe(true)
    expect(matches('What Is This? [1080p]', 'What Is That? [1080p]')).toBe(false)
  })
  it('matches nothing for an empty search', () => expect(searchMatcher('  ')).toBeNull())
})

describe('renameChoice', () => {
  const filters: TorrentFilters = { ...NO_FILTERS, categories: ['tv', 'tv/new', 'tvs'], excluded: { categories: ['tv/old'], tags: ['tv'] } }
  it('moves a renamed category and its subcategories, picked or excluded', () => {
    const next = renameChoice(filters, 'categories', 'tv', 'shows')
    expect(next.categories.toSorted()).toEqual(['shows', 'shows/new', 'tvs'])
    expect(next.excluded).toEqual({ categories: ['shows/old'], tags: ['tv'] })
  })
  it('lets a deleted category and its subcategories go', () => {
    const next = renameChoice(filters, 'categories', 'tv', null)
    expect(next.categories).toEqual(['tvs'])
    expect(next.excluded?.categories).toEqual([])
  })
  it('leaves the filters alone when the name is not among them', () => expect(renameChoice(filters, 'tags', 'other', 'x')).toBe(filters))
})

it('counts tags and categories named like an object\'s own fields', () => {
  const counts = countFilterOptions([torrent({ hash: 'a', category: 'toString', tags: 'constructor' })], new Map())
  expect(counts.tag.constructor).toBe(1)
  expect(counts.category.toString).toBe(1)
  expect(counts.tag.valueOf).toBeUndefined()
})

it('finds letters written as two characters, as names made on a Mac have them', () => {
  expect(searchMatcher('müller')!('Mu\u0308ller.mkv')).toBe(true)
  expect(searchMatcher('mü*')!('Mu\u0308ller.mkv')).toBe(true)
  expect(searchMatcher('Mu\u0308ller')!('Müller.mkv')).toBe(true)
})
