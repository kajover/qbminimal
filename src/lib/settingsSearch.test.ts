import { expect, it } from 'vitest'
import { findSettings, type FoundSetting } from './settingsSearch'

const setting = (id: string, label: string, group = 'General', help?: string): FoundSetting => ({ id, label, group, help, section: 's', sectionTitle: 'Downloads' })
const all = [setting('a', 'Log folder'), setting('b', 'Content layout', 'Folder names'), setting('c', 'Größe der Länge'), setting('d', 'Port', 'Listening', 'For incoming peers')]
const ids = (query: string) => findSettings(all, query).map(s => s.id)

it('finds every word, wherever it is, names first', () => {
  expect(ids('folder')).toEqual(['a', 'b'])
  expect(ids('names FOLDER')).toEqual(['b'])
  expect(ids('incoming port')).toEqual(['d'])
  expect(ids('folder port')).toEqual([])
})

it('leaves accents and capitals aside, and finds nothing for nothing', () => {
  expect(ids('lange')).toEqual(['c'])
  expect(ids('  ')).toEqual([])
})
