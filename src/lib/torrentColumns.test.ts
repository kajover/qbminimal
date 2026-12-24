import { describe, expect, it } from 'vitest'
import { COLUMN_IDS, DEFAULT_COLUMN_LAYOUT, TORRENT_FILTER_COLUMNS, sortTorrents, effectiveRatioLimit, moveColumn, ratioLimitShown, parseColumnLayout, resizeColumn, toggleColumn, trackerHost, visibleColumns, type ColumnId } from './torrentColumns'
import type { Torrent } from '@/types'

describe('column layout', () => {
  it('starts with the default columns', () => {
    expect(parseColumnLayout(null)).toEqual(DEFAULT_COLUMN_LAYOUT)
    expect(visibleColumns(DEFAULT_COLUMN_LAYOUT).slice(0, 2).map(def => def.id)).toEqual(['priority', 'name'])
    const ids = visibleColumns(DEFAULT_COLUMN_LAYOUT).map(def => def.id)
    expect(ids[ids.indexOf('ratio') + 1]).toBe('popularity')
  })

  it('keeps a saved layout and adds columns it did not know about next to their neighbours, with their default visibility', () => {
    const layout = parseColumnLayout(JSON.stringify({ version: 2, order: ['ratio', 'name', 'bogus'], hidden: ['size', 'name'], widths: { name: 5, ratio: 90, bogus: 3 } }))
    expect(layout.order.slice(0, 3)).toEqual(['priority', 'ratio', 'popularity'])
    expect(layout.order).toHaveLength(COLUMN_IDS.length)
    expect(layout.hidden).toContain('size')
    expect(layout.hidden).toContain('tags')
    expect(layout.hidden).not.toContain('name')
    expect(layout.hidden).not.toContain('progress')
    expect(layout.widths).toEqual({ name: 120, ratio: 90 })
  })

  it('brings the # column to the front, shown, in layouts saved before it led', () => {
    const order = COLUMN_IDS.filter(id => id !== 'priority' && id !== 'popularity')
    const layout = parseColumnLayout(JSON.stringify({ order: [...order.slice(0, 20), 'priority', ...order.slice(20)], hidden: ['priority', 'tags'], widths: {} }))
    expect(layout.order.slice(0, 2)).toEqual(['priority', 'name'])
    expect(layout.order[layout.order.indexOf('ratio') + 1]).toBe('popularity')
    expect(layout.hidden).toEqual(['tags'])
  })

  it('falls back to defaults for broken data', () => {
    expect(parseColumnLayout('{')).toEqual(DEFAULT_COLUMN_LAYOUT)
  })

  it('hides and shows columns, but never the name', () => {
    expect(toggleColumn(DEFAULT_COLUMN_LAYOUT, 'size').hidden).toContain('size')
    expect(toggleColumn(DEFAULT_COLUMN_LAYOUT, 'tags').hidden).not.toContain('tags')
    expect(toggleColumn(DEFAULT_COLUMN_LAYOUT, 'name')).toBe(DEFAULT_COLUMN_LAYOUT)
  })

  it('moves a column to where it is dragged', () => {
    expect(moveColumn(DEFAULT_COLUMN_LAYOUT, 'ratio', 'name').order.slice(0, 3)).toEqual(['priority', 'ratio', 'name'])
    expect(moveColumn(DEFAULT_COLUMN_LAYOUT, 'ratio', 'ratio')).toBe(DEFAULT_COLUMN_LAYOUT)
  })

  it('keeps dates whole, even with a narrower saved width', () => {
    expect(parseColumnLayout(JSON.stringify({ version: 2, order: [...COLUMN_IDS], hidden: [], widths: { added_on: 120 } })).widths.added_on).toBe(132)
  })

  it('keeps widths within limits', () => {
    expect(resizeColumn(DEFAULT_COLUMN_LAYOUT, 'size', 10).widths.size).toBe(48)
    expect(resizeColumn(DEFAULT_COLUMN_LAYOUT, 'size', 5000).widths.size).toBe(1200)
  })
})

describe('sorting', () => {
  // Which of the two comes first: below 0 for the first, above for the second.
  const compareTorrents = (a: Torrent, b: Torrent, id: ColumnId) => (sortTorrents([b, a], id, 'asc')[0] === a ? -1 : 1)
  const t = (fields: Partial<Torrent>) => ({ name: 'a', eta: 0, priority: 0, ...fields }) as Torrent

  it('sorts names naturally and numbers by value', () => {
    expect(compareTorrents(t({ name: 'file 2' }), t({ name: 'file 10' }), 'name')).toBeLessThan(0)
    expect(compareTorrents(t({ ratio: 2 }), t({ ratio: 0.5 }), 'ratio')).toBeGreaterThan(0)
  })

  it('puts unknown ETAs and queue positions last', () => {
    expect(compareTorrents(t({ eta: 8640000 }), t({ eta: 60 }), 'eta')).toBeGreaterThan(0)
    expect(compareTorrents(t({ priority: -1 }), t({ priority: 3 }), 'priority')).toBeGreaterThan(0)
  })

  it('puts unlimited speeds after every limit', () => {
    expect(compareTorrents(t({ dl_limit: 0 }), t({ dl_limit: 1024 }), 'dl_limit')).toBeGreaterThan(0)
    expect(compareTorrents(t({ up_limit: -1 }), t({ up_limit: 1024 }), 'up_limit')).toBeGreaterThan(0)
  })

  it('ranks an infinite ratio (-1) highest, and only a lower bound finds it', () => {
    expect(compareTorrents(t({ ratio: -1 }), t({ ratio: 40 }), 'ratio')).toBeGreaterThan(0)
    expect(TORRENT_FILTER_COLUMNS.find(col => col.id === 'ratio')!.value(t({ ratio: -1 }))).toBe(Infinity)
  })

  it('does not take a torrent still waiting for its details as public', () => {
    // qBittorrent sends null until a magnet link's details arrive.
    expect(compareTorrents(t({ private: null }), t({ private: false }), 'private')).toBeLessThan(0)
    const column = TORRENT_FILTER_COLUMNS.find(({ id }) => id === 'private')!
    expect([null, undefined, false, true].map(value => column.value(t({ private: value })))).toEqual(['', '', 'no', 'yes'])
  })

  it('ranks infinite popularity highest and unknown lowest', () => {
    expect(compareTorrents(t({ popularity: -1 }), t({ popularity: 40 }), 'popularity')).toBeGreaterThan(0)
    expect(compareTorrents(t({}), t({ popularity: 0 }), 'popularity')).toBeLessThan(0)
  })

  it('resolves, sorts, and filters ratio limits', () => {
    expect(effectiveRatioLimit(t({ ratio_limit: -2, max_ratio: 1.5 }))).toBe(1.5)
    expect(effectiveRatioLimit(t({ ratio_limit: -1 }))).toBe(-1)
    expect(effectiveRatioLimit(t({ ratio_limit: -2 }))).toBeUndefined()

    expect(compareTorrents(t({ max_ratio: 2 }), t({ max_ratio: 1 }), 'ratio_limit')).toBeGreaterThan(0)
    expect(compareTorrents(t({ max_ratio: -1 }), t({ max_ratio: 10 }), 'ratio_limit')).toBeGreaterThan(0)
    expect(compareTorrents(t({ ratio_limit: -2 }), t({ max_ratio: 0 }), 'ratio_limit')).toBeLessThan(0)

    const filter = TORRENT_FILTER_COLUMNS.find(col => col.id === 'ratio_limit')!
    expect(filter.kind).toBe('number')
    expect(filter.value(t({ max_ratio: 1.5 }))).toBe(1.5)
    expect(filter.value(t({ max_ratio: -1 }))).toBe(Infinity)
    expect(filter.value(t({ ratio_limit: -2 }))).toBeNaN()
  })

  it('shows a ratio limit and whether it comes from the global setting', () => {
    expect(ratioLimitShown(t({ ratio_limit: -2, max_ratio: 1.5 }))).toEqual({ text: '1.50', inherited: true })
    expect(ratioLimitShown(t({ ratio_limit: 2, max_ratio: 2 }))).toEqual({ text: '2.00', inherited: false })
    expect(ratioLimitShown(t({ ratio_limit: -1, max_ratio: -1 }))).toEqual({ text: '∞', inherited: false })
    expect(ratioLimitShown(t({ ratio_limit: -2 }))).toEqual({ text: 'Default', inherited: true })
    expect(ratioLimitShown(t({ ratio_limit: -3 }))).toBeNull()
  })

  it('shows trackers by host', () => {
    expect(trackerHost('https://tracker.example.org:443/announce')).toBe('tracker.example.org')
    expect(trackerHost('')).toBe('')
  })
})

describe('sorting the list', () => {
  const t = (name: string, size: number, tracker = '') => ({ name, size, tracker }) as Torrent
  const names = (list: Torrent[]) => list.map(torrent => torrent.name)
  it('orders by the column, then equal values by name, both ways', () => {
    const list = [t('b', 2), t('file 10', 1), t('file 2', 1), t('A', 3)]
    expect(names(sortTorrents(list, 'size', 'asc'))).toEqual(['file 2', 'file 10', 'b', 'A'])
    expect(names(sortTorrents(list, 'size', 'desc'))).toEqual(['A', 'b', 'file 10', 'file 2'])
    expect(names(sortTorrents(list, 'name', 'asc'))).toEqual(['A', 'b', 'file 2', 'file 10'])
  })
  it('takes up names that are new, gone or changed since the last time', () => {
    expect(names(sortTorrents([t('b', 0), t('d', 0)], 'name', 'asc'))).toEqual(['b', 'd'])
    expect(names(sortTorrents([t('d', 0), t('c', 0), t('b', 0), t('a', 0)], 'name', 'asc'))).toEqual(['a', 'b', 'c', 'd'])
    expect(names(sortTorrents([t('d', 0), t('b', 0)], 'name', 'desc'))).toEqual(['d', 'b'])
  })
  it('keeps the order given for names that differ only in capitals or accents', () => {
    expect(names(sortTorrents([t('Été', 0), t('ete', 0), t('ETE', 0), t('a', 0)], 'name', 'asc'))).toEqual(['a', 'Été', 'ete', 'ETE'])
  })
  it('sorts trackers by host', () => {
    const list = [t('x', 0, 'https://zeta.org/announce'), t('y', 0, 'udp://alpha.net:80')]
    expect(names(sortTorrents(list, 'tracker', 'asc'))).toEqual(['y', 'x'])
  })
})

it("sorts statuses in qBittorrent's order, equal ones by name", () => {
  const states = ['error', 'stoppedUP', 'stalledUP', 'uploading', 'queuedDL', 'downloading', 'forcedDL', 'unknown', 'metaDL']
  const list = states.map(state => ({ hash: state, name: state, state }) as Torrent)
  expect(sortTorrents(list, 'state', 'asc').map(torrent => torrent.state)).toEqual(['unknown', 'forcedDL', 'downloading', 'metaDL', 'uploading', 'stalledUP', 'queuedDL', 'stoppedUP', 'error'])
  const same = ['b', 'a'].map(name => ({ hash: name, name, state: 'uploading' }) as Torrent)
  expect(sortTorrents(same, 'state', 'asc').map(torrent => torrent.name)).toEqual(['a', 'b'])
})
