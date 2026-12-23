import { useCallback, useLayoutEffect, useState } from 'react'
import { menuOpeners } from '@/lib/menuOpeners'

// What had the focus when a dialog opened. A menu that closes as its dialog opens stands for the
// button that opened the menu, or for what had the focus when it was right-clicked.
function openerOf(element: Element | null): HTMLElement | null {
  let opener = element
  for (let menu = opener?.closest('[role="menu"]'); menu; menu = opener?.closest('[role="menu"]')) {
    opener = document.getElementById(menu.getAttribute('aria-labelledby') ?? '') ?? menuOpeners.get(menu) ?? null
  }
  return opener instanceof HTMLElement && opener !== document.body ? opener : null
}

// Notes the opener as the dialog is drawn: a field with autoFocus takes the focus right after.
function NoteOpener({ onNote }: { onNote: (opener: HTMLElement | null) => void }) {
  const [opener] = useState(() => openerOf(document.activeElement))
  useLayoutEffect(() => onNote(opener), [onNote, opener])
  return null
}

// Gives the focus back to what opened a dialog or sheet. Radix does so only for a dialog's own
// trigger, which ours don't have, so the keyboard would start over at the top of the page.
// `note` goes inside the dialog's content. Left alone if something else has the focus by then.
export function useFocusReturn() {
  const [opener, setOpener] = useState<HTMLElement | null>(null)
  const giveBack = useCallback((event: Event) => {
    event.preventDefault()
    if (document.activeElement === document.body && opener?.isConnected) opener.focus({ preventScroll: true })
  }, [opener])
  return { note: <NoteOpener onNote={setOpener} />, giveBack }
}
