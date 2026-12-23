import { afterEach, describe, expect, it, vi } from 'vitest'
import { latestFirst, parseSavedSearches, readSavedSearches, rememberSearch, searchTexts } from './searchPatterns'

describe('parseSavedSearches', () => {
  it('reads saved searches with their plugin and category', () => {
    expect(parseSavedSearches(JSON.stringify({ 3: { pattern: 'linux', plugins: 'demo', category: 'software' } })))
      .toEqual({ 3: { pattern: 'linux', plugins: 'demo', category: 'software' } })
  })

  it('reads the text-only entries of older versions', () => {
    expect(parseSavedSearches(JSON.stringify({ 1: 'debian' }))).toEqual({ 1: { pattern: 'debian', plugins: 'enabled', category: 'all' } })
  })

  it('drops anything unreadable', () => {
    expect(parseSavedSearches(JSON.stringify({ 1: 5, 2: { plugins: 'x' } }))).toEqual({})
    expect(parseSavedSearches('not json')).toEqual({})
    expect(parseSavedSearches(null)).toEqual({})
  })
})

describe('the list of searches', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
  const job = (id: number, pattern?: string) => ({ id, status: 'Stopped', total: 0, ...(pattern && { pattern, category: 'tv' }) })
  const search = (pattern: string) => ({ pattern, plugins: 'enabled', category: 'all' })
  const storage = () => {
    const kept = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => kept.set(key, value), removeItem: (key: string) => kept.delete(key) })
  }

  // qBittorrent 5.2 numbers searches at random and lists them in no order.
  it('starts with the latest, whatever order qBittorrent lists them in', () => {
    storage()
    vi.useFakeTimers()
    for (const [id, pattern] of [[900, 'first'], [20, 'second'], [500, 'third']] as const) {
      rememberSearch(id, search(pattern))
      vi.advanceTimersByTime(1000)
    }
    expect(latestFirst([job(500), job(7), job(900), job(20)], readSavedSearches()).map(({ id }) => id)).toEqual([500, 20, 900, 7])
  })

  it('takes the order and the texts from qBittorrent 5.3', () => {
    storage()
    rememberSearch(900, search('mine'))
    const jobs = [job(900, 'mine'), job(20, 'from my phone')]
    expect(latestFirst(jobs, searchTexts(jobs)).map(({ id }) => id)).toEqual([20, 900])
    expect(searchTexts(jobs)).toMatchObject({ 900: { pattern: 'mine', category: 'all' }, 20: { pattern: 'from my phone', category: 'tv' } })
  })
})
