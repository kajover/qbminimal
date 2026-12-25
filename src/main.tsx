import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { startTheme } from './lib/theme'
import { loadLanguage, t } from './i18n'
import { readMagnetFromAddress, sendToAdd } from './lib/incoming'
import { applyTextSize } from './lib/textSize'
import { applyDisplayOptions } from './lib/displayOptions'
import { startScrollbars } from './lib/scrollbars'
// Inter's upright variable font, as qui's themes use, split by script: a page downloads only the
// parts its text uses. Silkscreen, the pixel font for the page titles, is in index.css.
import '@fontsource-variable/inter/wght.css'
import './index.css'

// Opened by the browser for a magnet link: it goes to the Add page, and off the address.
const magnet = readMagnetFromAddress(window.location)
if (magnet) {
  sendToAdd({ links: [magnet] })
  window.history.replaceState(null, '', window.location.pathname)
}

// Safari 17.4 and newer have a native iOS switch; elsewhere index.css draws one.
if ('switch' in HTMLInputElement.prototype) document.documentElement.classList.add('native-switch')

// iPhone and iPad: Safari zooms the page in when a field under 16px gets focus, and the zoom stays
// afterwards. A maximum scale stops that, so fields keep the app's 14px; iOS still lets people
// pinch to zoom. Other systems would block pinch zoom with it, so it is set on iOS only.
if (CSS.supports('-webkit-touch-callout', 'none')) {
  const viewport = document.querySelector('meta[name="viewport"]')
  viewport?.setAttribute('content', `${viewport.getAttribute('content')}, maximum-scale=1`)
}

// The theme, text size and other looks chosen in Settings apply before anything is drawn.
startTheme()
applyTextSize()
applyDisplayOptions()
// Scrollbars of our own, shown only on the strip along what scrolls (see scrollbars.ts).
startScrollbars()

// Focus rings show only while the keyboard moves the focus: a pointer hides them (index.css,
// the focus-visible variant), and Tab or an arrow key shows them again.
const FOCUS_KEYS = new Set(['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'])
addEventListener('pointerdown', () => { document.documentElement.dataset.pointer = '' }, { capture: true, passive: true })
addEventListener('keydown', (event) => { if (FOCUS_KEYS.has(event.key)) delete document.documentElement.dataset.pointer }, { capture: true })

// A finger that lands on nothing selects nothing until it lifts (index.css). While a menu is open the
// page ignores touches, so a hold on the button that closes it counts as one, and an iPhone went on
// to select the nearest text, whose handles and Copy menu then caught the next taps.
addEventListener('pointerdown', (event) => {
  const page = document.documentElement
  if (event.pointerType === 'mouse' || (event.target !== page && event.target !== document.body)) return
  page.dataset.touchedNothing = ''
}, { capture: true, passive: true })
for (const end of ['touchend', 'touchcancel'] as const) {
  addEventListener(end, () => { delete document.documentElement.dataset.touchedNothing }, { capture: true, passive: true })
}

const root = document.getElementById('root')
if (!root) throw new Error('index.html needs a #root element')

// The fonts for the language, before the first draw: columns and tabs are sized by
// measuring text, which would use the fallback font until Inter has loaded. At most a moment.
// Which fonts the language's text uses comes from index.css, the one place that decides it (by the
// page's lang): Inter unless the script needs the system font, Silkscreen for titles it can write.
const usesFont = (className: string, font: string) => {
  const probe = document.createElement('h2')
  probe.className = className
  document.body.append(probe)
  const uses = getComputedStyle(probe).fontFamily.replace(/["']/g, '').startsWith(font)
  probe.remove()
  return uses
}
const fontReady = (sample: string) => Promise.race([
  Promise.all([
    usesFont('', 'Inter') ? document.fonts?.load(`500 14px 'Inter Variable'`, sample) : null,
    usesFont('page-title', 'Silkscreen') ? document.fonts?.load(`16px 'Silkscreen'`, sample) : null,
  ]).catch(() => undefined),
  new Promise(resolve => setTimeout(resolve, 800)),
])

// The language loads before the app's own modules, so all their text comes out translated.
void loadLanguage()
  .then(async () => {
    const [{ default: App }] = await Promise.all([import('./App'), fontReady(`Aa ${t('Downloading')} ${t('Settings')}`)])
    createRoot(root).render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
  })
