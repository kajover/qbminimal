import { createSignal } from '@/lib/signal'
import { useSyncExternalStore } from 'react'
import { readStored, writeStored } from './storage'

// Light, dark, or following the device. The choice is kept under the same key the app used before,
// so a theme picked earlier still applies.
export type Theme = 'system' | 'light' | 'dark'
const THEME_KEY = 'theme'
const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)')

const changes = createSignal()

export function chosenTheme(): Theme {
  const stored = readStored(THEME_KEY)
  return stored === 'light' || stored === 'dark' ? stored : 'system'
}

// Marks the page .dark when it should be dark, and tells the browser which scheme its own parts
// (scrollbars, form controls) should use.
export function applyTheme(theme: Theme = chosenTheme()) {
  const dark = theme === 'dark' || (theme === 'system' && darkQuery().matches)
  const changed = document.documentElement.classList.contains('dark') !== dark
  document.documentElement.classList.toggle('dark', dark)
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
  if (changed) repaintStatusBar()
}

// iPhone Safari paints the strip behind the clock in the colour of what's fixed at the top, and
// reads it only when that's another element, not when its colour changes: it stayed white in dark
// mode. So one in the new colour lies over the header's edge for a moment. Safari finds it as a
// finger would, so it can't be thinner or let taps through.
function repaintStatusBar() {
  if (!CSS.supports('-webkit-touch-callout', 'none')) return
  const strip = document.createElement('div')
  strip.setAttribute('aria-hidden', 'true')
  strip.style.cssText = 'position:fixed;top:0;left:0;right:0;height:20px;z-index:100;background:var(--background)'
  document.body?.append(strip)
  window.setTimeout(() => strip.remove(), 500)
}

export function setTheme(theme: Theme) {
  writeStored(THEME_KEY, theme === 'system' ? null : theme)
  applyTheme(theme)
  changes.notify()
}

// Applies the saved theme now and follows the device's setting while that is the choice.
export function startTheme() {
  applyTheme()
  darkQuery().addEventListener('change', () => { if (chosenTheme() === 'system') applyTheme('system') })
}

const subscribe = changes.subscribe

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, chosenTheme)
  return { theme, setTheme }
}
