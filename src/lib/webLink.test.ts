import { expect, it } from 'vitest'
import { webLink } from './webLink'

it('takes websites and magnet links only', () => {
  expect(webLink(' https://example.org/a')).toBe('https://example.org/a')
  expect(webLink('magnet:?xt=urn:btih:1')).toBe('magnet:?xt=urn:btih:1')
  for (const url of ['javascript:alert(1)', '/view/1', 'example.org', '', undefined]) expect(webLink(url)).toBeUndefined()
})
