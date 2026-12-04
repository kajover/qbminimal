import { describe, expect, it } from 'vitest'
import { planRenames, renameEntries, type RenameOptions } from './multiRename'

const options = (extra: Partial<RenameOptions>): RenameOptions => ({
  search: '', replacement: '', useRegex: false, allOccurrences: false, caseSensitive: false,
  part: 'all', includeFiles: true, includeFolders: false, numberFrom: 0, ...extra,
})
const files = ['Show/Show.S01E01.mkv', 'Show/Show.S01E02.mkv', 'Show/notes.txt']

describe('multi-rename', () => {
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

  it('makes no plan from an invalid regular expression', () => {
    expect(planRenames(renameEntries(files), options({ search: '(', useRegex: true }))).toEqual([])
  })
})
