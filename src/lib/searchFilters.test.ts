import { expect, it } from 'vitest'
import type { SearchResult } from '@/types'
import { countText, SEARCH_FILTER_COLUMNS, withoutRepeats, sizeText } from './searchFilters'

const result = (fileName: string, fileUrl: string, engineName = 'a') => ({ fileName, fileUrl, engineName, descrLink: '' }) as SearchResult

it('shows a torrent found twice by one plugin once, and keeps the rest in order', () => {
  const results = [result('one', 'magnet:1'), result('two', 'magnet:2'), result('one', 'magnet:1'), result('one', 'magnet:1', 'b'), result('three', '')]
  expect(withoutRepeats(results)).toEqual([results[0], results[1], results[3], results[4]])
})

it('takes -1 seeds as unknown, not as a number', () => {
  expect([countText(-1), countText(0)]).toEqual(['-', '0'])
  expect(SEARCH_FILTER_COLUMNS.find(column => column.id === 'nbSeeders')!.value({ nbSeeders: -1 } as SearchResult)).toBeNaN()
})

it('shows a size the site does not tell as unknown', () => {
  expect(sizeText(-1)).toBe('-')
  expect(sizeText(0)).toBe('0 B')
})
