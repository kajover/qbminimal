import { expect, it } from 'vitest'
import { sortNames } from './collate'

it('sorts names as a person would, not capitals first, and leaves the list given alone', () => {
  const names = ['movies', 'TV', 'anime', 'Books']
  expect(sortNames(names)).toEqual(['anime', 'Books', 'movies', 'TV'])
  expect(names[0]).toBe('movies')
  expect(sortNames(['Season 10', 'Season 2', 'Season 1'])).toEqual(['Season 1', 'Season 2', 'Season 10'])
})
