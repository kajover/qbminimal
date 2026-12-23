import { useEffect, useRef } from 'react'
import { KEY_TAKING_LAYERS } from '@/hooks/useListShortcuts'
import { pressedKey } from '@/lib/shortcutKeys'
import { MENU_PAGES, type PageId } from '@/components/navigation'

// The same letters on every page: S goes to the page's search field, N adds, F shows or hides the
// filters, V switches the view. A page marks what each letter works with `data-key`, and the first
// one in view is used. The torrent list handles its own, with more to do.
function pressPageKey(key: string, event: KeyboardEvent) {
  if (!/^[snfv]$/.test(key)) return
  const target = [...document.querySelectorAll<HTMLElement>(`[data-key="${key}"]`)].find(element => element.getClientRects().length > 0)
  if (!target) return
  event.preventDefault()
  if (target.matches('input, textarea')) target.focus()
  else target.click()
}

// G and then a page's number, 1 to 7 in the menu's order, goes to that page. Not while typing or
// with a window or menu open.
export function usePageKeys(onNavigate: (page: PageId) => void) {
  const navigate = useRef(onNavigate)
  useEffect(() => { navigate.current = onNavigate })
  useEffect(() => {
    let armed = 0
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (event.metaKey || event.ctrlKey || event.altKey || target.closest?.('input, textarea, select, [contenteditable="true"]') || document.querySelector(KEY_TAKING_LAYERS)) return
      // French keyboards need Shift for a digit, which doesn't end the wait for one.
      if (event.key === 'Shift') return
      const key = pressedKey(event)
      if (armed && Date.now() - armed < 1500 && /^[1-9]$/.test(key)) {
        const next = MENU_PAGES[Number(key) - 1]
        armed = 0
        if (next) {
          event.preventDefault()
          navigate.current(next.id)
        }
      } else {
        armed = key === 'g' && !event.shiftKey ? Date.now() : 0
        if (!armed && !event.shiftKey && !event.defaultPrevented) pressPageKey(key, event)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
