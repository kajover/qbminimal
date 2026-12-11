import { describe, expect, it } from 'vitest'
import { DEFAULT_LIST_SETTINGS, parseListSettings } from './listSettings'

describe('parseListSettings', () => {
  it('reads saved settings', () => {
    const saved = { sortField: 'added_on', sortDirection: 'desc', view: 'table' }
    expect(parseListSettings(JSON.stringify({ ...saved, version: 2 }))).toEqual(saved)
  })

  it('leaves filters saved by older versions behind', () => {
    expect(parseListSettings(JSON.stringify({ status: 'seeding', category: 'Linux', version: 2 }))).toEqual(DEFAULT_LIST_SETTINGS)
  })

  it('sorts newest first, as qui does, unless chosen otherwise since', () => {
    expect(DEFAULT_LIST_SETTINGS).toMatchObject({ sortField: 'added_on', sortDirection: 'desc' })
    const older = parseListSettings(JSON.stringify({ sortField: 'name', sortDirection: 'desc', view: 'cards' }))
    expect(older).toMatchObject({ sortField: 'added_on', sortDirection: 'desc', view: 'cards' })
    // The old default, the queue order, was saved without being chosen.
    expect(parseListSettings(JSON.stringify({ sortField: 'priority', sortDirection: 'asc', version: 3 }))).toMatchObject({ sortField: 'added_on', sortDirection: 'desc' })
    expect(parseListSettings(JSON.stringify({ sortField: 'size', sortDirection: 'asc', version: 3 }))).toMatchObject({ sortField: 'size', sortDirection: 'asc' })
    expect(parseListSettings(JSON.stringify({ sortField: 'priority', sortDirection: 'asc', version: 4 }))).toMatchObject({ sortField: 'priority', sortDirection: 'asc' })
  })

  it('uses defaults for missing, broken, or unknown values', () => {
    expect(parseListSettings(null)).toEqual(DEFAULT_LIST_SETTINGS)
    expect(parseListSettings('not json')).toEqual(DEFAULT_LIST_SETTINGS)
    expect(parseListSettings(JSON.stringify({ sortField: 'colour', status: 'gone', category: 5, view: 'grid', pageSize: 7 }))).toEqual(DEFAULT_LIST_SETTINGS)
  })
})
