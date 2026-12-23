// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyTheme, chosenTheme, setTheme } from './theme'

describe('theme', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('dark'), media: query, addEventListener: () => {}, removeEventListener: () => {} }))
  })
  afterEach(() => {
    setTheme('system')
    vi.unstubAllGlobals()
  })

  it('follows the device by default', () => {
    expect(chosenTheme()).toBe('system')
    applyTheme()
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })

  it('remembers a picked theme under the old key', () => {
    setTheme('light')
    expect(localStorage.getItem('theme')).toBe('light')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(document.documentElement.style.colorScheme).toBe('light')
  })

  describe('the strip behind the iPhone\'s clock', () => {
    const strip = () => document.body.querySelector<HTMLElement>('[aria-hidden="true"]')
    beforeEach(() => {
      vi.useFakeTimers()
      setTheme('light')
      vi.runAllTimers()
    })
    afterEach(() => vi.useRealTimers())

    it('gets something new to read its colour from when the theme changes', () => {
      vi.stubGlobal('CSS', { supports: () => true })
      applyTheme('dark')
      expect(strip()?.style.position).toBe('fixed')
      vi.runAllTimers()
      expect(strip()).toBeNull()
      // Only for a change.
      applyTheme('dark')
      expect(strip()).toBeNull()
    })

    it('is left alone in other browsers', () => {
      vi.stubGlobal('CSS', { supports: () => false })
      applyTheme('dark')
      expect(strip()).toBeNull()
    })
  })
})
