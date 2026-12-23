import { describe, expect, it } from 'vitest'
import { planRenames, renameClashes, renameEntries, renameOrder, type RenameOptions } from './multiRename'

const options = (extra: Partial<RenameOptions>): RenameOptions => ({
  search: '', replacement: '', useRegex: false, allOccurrences: false, caseSensitive: false,
  part: 'all', includeFiles: true, includeFolders: false, numberFrom: 0, ...extra,
})
const files = ['Show/Show.S01E01.mkv', 'Show/Show.S01E02.mkv', 'Show/notes.txt']

describe('multi-rename', () => {
  it('numbers files in the order qBittorrent does: folders first, and 2 before 10', () => {
    const paths = ['S/ep10.mkv', 'S/ep2.mkv', 'S/ep1.mkv', 'S/x/ep3.mkv']
    expect(renameEntries(paths).filter(entry => !entry.folder).map(entry => entry.path)).toEqual(['S/x/ep3.mkv', 'S/ep1.mkv', 'S/ep2.mkv', 'S/ep10.mkv'])
  })

  it('lists folders before their contents', () => {
    expect(renameEntries(files).map(entry => entry.path)).toEqual(['Show', 'Show/notes.txt', 'Show/Show.S01E01.mkv', 'Show/Show.S01E02.mkv'])
  })

  it('replaces plain text in files only, by default', () => {
    const plan = planRenames(renameEntries(files), options({ search: 'show', replacement: 'Series' }))
    expect(plan.map(entry => entry.newPath)).toEqual(['Show/Series.S01E01.mkv', 'Show/Series.S01E02.mkv'])
  })

  it('uses groups and numbers from a regular expression', () => {
    const plan = planRenames(renameEntries(files), options({ search: 'S(\\d+)E(\\d+)', replacement: '$1x$2 #$dd', useRegex: true, numberFrom: 1 }))
    expect(plan.map(entry => entry.newName)).toEqual(['Show.01x01 #01.mkv', 'Show.01x02 #02.mkv'])
  })

  it('works on the extension alone, and keeps an escaped $', () => {
    const plan = planRenames(renameEntries(files), options({ search: 'txt', replacement: 'md\\$', part: 'extension' }))
    expect(plan.map(entry => entry.newName)).toEqual(['notes.md$'])
  })

  it('renames folders when asked', () => {
    const plan = planRenames(renameEntries(files), options({ search: 'Show', replacement: 'Series', caseSensitive: true, includeFiles: false, includeFolders: true }))
    expect(plan).toEqual([{ path: 'Show', folder: true, name: 'Show', newName: 'Series', newPath: 'Series' }])
  })

  it('finds names that would be the same or empty', () => {
    const clashes = (paths: string[], extra: Partial<RenameOptions>) => { const entries = renameEntries(paths); return [...renameClashes(entries, planRenames(entries, options(extra)))] }
    expect(clashes(files, { search: '\\d+(?=\\.mkv)', replacement: '', useRegex: true })).toEqual(['Show/Show.S01E01.mkv', 'Show/Show.S01E02.mkv'])
    // One that isn't renamed already has the name.
    expect(clashes(['a.txt', 'b.txt'], { search: 'a', replacement: 'b', part: 'name' })).toEqual(['a.txt'])
    expect(clashes(['notes'], { search: 'notes' })).toEqual(['notes'])
    // The same name in another folder is fine, and so is one that's freed.
    expect(clashes(['x/a', 'y/b'], { search: 'a', replacement: 'b' })).toEqual([])
    // Two that swap names: qBittorrent renames one at a time, and refuses a name still taken.
    expect(clashes(['01-02', '02-01', '03-04'], { search: '(\\d+)-(\\d+)', replacement: '$2-$1', useRegex: true })).toEqual(['01-02', '02-01'])
    expect(clashes(['1', '2'], { search: '\\d', replacement: '$d', useRegex: true, numberFrom: 2 })).toEqual([])
  })

  it('renames what a folder holds first, and frees a name before it is taken', () => {
    const order = (paths: string[], extra: Partial<RenameOptions>) => renameOrder(planRenames(renameEntries(paths), options({ useRegex: true, ...extra }))).map(entry => entry.path)
    expect(order(['1', '2', '3'], { search: '\\d', replacement: '$d', numberFrom: 2 })).toEqual(['3', '2', '1'])
    expect(order(['2', '3', '4'], { search: '\\d', replacement: '$d', numberFrom: 1 })).toEqual(['2', '3', '4'])
    expect(order(['s/s1', 's/t/s2'], { search: 's', replacement: 'x', includeFolders: true })).toEqual(['s/t/s2', 's/s1', 's'])
  })

  it('makes no plan from an invalid regular expression', () => {
    expect(planRenames(renameEntries(files), options({ search: '(', useRegex: true }))).toEqual([])
  })
})

it('refuses names with a slash, which would move the files', () => {
  const entries = renameEntries(['ACDC 1.mp3', 'other.mp3'])
  const plan = planRenames(entries, options({ search: 'ACDC', replacement: 'AC/DC' }))
  expect(plan).toHaveLength(1)
  expect([...renameClashes(entries, plan)]).toEqual(['ACDC 1.mp3'])
})
