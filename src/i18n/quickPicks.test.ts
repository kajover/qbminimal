// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { currentLanguage, setLanguage } from './index'

afterEach(() => localStorage.clear())

it('shows the language picked last, though one picked before loads later', async () => {
  // English needs no file, so it's there before German is.
  await Promise.all([setLanguage('de'), setLanguage('en')])
  expect(currentLanguage()).toBe('en')
  expect(document.documentElement.lang).toBe('en')
})
