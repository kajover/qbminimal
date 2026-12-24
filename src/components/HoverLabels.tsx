import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

// One hover label for the whole app: resting the mouse on anything with a title, or on a control with
// an aria-label, or reaching a control with the keyboard, shows its text just above it, quicker and
// more legible than the browser's own tooltip, which it replaces. A greyed-out button shows its own
// too, or its wrapper's title, which says why it's unavailable. Touch screens have no hover, so they
// get none, except from a button that is there only to explain (data-tap-hint): a tap shows its label,
// and a click leaves it. Buttons with their own Tooltip (data-own-tooltip) are left to it.
const CONTROL = 'button, a[href], [role="button"], [role="tab"], [role="switch"], [role="checkbox"], select, summary'
const TITLED = '[title], [data-hover-title]'
const DELAY_MS = 400
// Names and other texts wait longer, so moving over a list doesn't flash one after the other.
const TEXT_DELAY_MS = 700
const GAP = 6

const isField = (element: Element) => element.matches('input, textarea')

function labelOf(element: Element): string {
  return (element.getAttribute('title') || element.getAttribute('data-hover-title') || element.getAttribute('aria-label') || '').trim()
}

// Texts for screen readers only are 1px wide, which isn't being cut off.
const isCut = (element: Element) => element.clientWidth > 1 && element.scrollWidth > element.clientWidth + 1
const isCutWithin = (element: Element): boolean => isCut(element) || [...element.children].some(isCutWithin)

// The text may be cut by the element, one inside it, or the line around it.
function isCutOff(element: Element): boolean {
  const line = element.parentElement
  return isCutWithin(element) || (!!line && isCut(line) && getComputedStyle(line).textOverflow === 'ellipsis')
}

function findTarget(from: EventTarget | null): HTMLElement | null {
  if (!(from instanceof Element) || from.closest('[data-own-tooltip]')) return null
  const target = from.closest<HTMLElement>(`${CONTROL}, ${TITLED}`)
  return target && labelOf(target) ? target : null
}

// Greyed-out controls ignore the pointer, so it's their parent that says the mouse is there.
function greyedOutAt(e: PointerEvent): HTMLElement | null {
  if (!(e.target instanceof Element)) return null
  for (const control of e.target.querySelectorAll<HTMLElement>(':scope > :disabled, :scope > [aria-disabled="true"]')) {
    const { left, right, top, bottom } = control.getBoundingClientRect()
    if (e.clientX >= left && e.clientX < right && e.clientY >= top && e.clientY < bottom) return control
  }
  return null
}

const tapHint = (e: Event) => (e.target instanceof Element ? e.target.closest<HTMLElement>('[data-tap-hint]') : null)

function targetAt(e: PointerEvent): HTMLElement | null {
  const target = findTarget(e.target)
  const greyedOut = greyedOutAt(e)
  // Its wrapper's title is the reason, which says more than its name.
  return greyedOut && labelOf(greyedOut) && target !== greyedOut.parentElement ? greyedOut : target
}

// A label that only repeats the text on the screen adds nothing.
const isWorthShowing = (target: HTMLElement) => labelOf(target) !== target.textContent?.trim() || isCutOff(target)

export function HoverLabels() {
  const [shown, setShown] = useState<{ text: string; rect: DOMRect } | null>(null)
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let current: HTMLElement | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    // The browser's tooltip would show as well, so the title is set aside while the mouse is there.
    const setTitleAside = (target: HTMLElement) => {
      const title = target.getAttribute('title')
      if (!title) return
      target.setAttribute('data-hover-title', title)
      // Emptied rather than removed: then taking it away for good can be told from this.
      target.setAttribute('title', '')
    }
    // A click can change what a button says, or a list draw another torrent in the same row.
    const titles = new MutationObserver(() => {
      if (!current || current.getAttribute('title') === '') return
      if (current.hasAttribute('title')) setTitleAside(current)
      else current.removeAttribute('data-hover-title')
      const text = labelOf(current)
      setShown(now => now && (text ? { ...now, text } : null))
    })
    const take = (target: HTMLElement) => {
      current = target
      setTitleAside(target)
      titles.observe(target, { attributes: true, attributeFilter: ['title'] })
    }
    const restoreTitle = () => {
      const kept = current?.getAttribute('data-hover-title')
      if (current && kept !== null && kept !== undefined) {
        // A title React set meanwhile is newer than the one kept, and stays.
        if (current.getAttribute('title') === '') current.setAttribute('title', kept)
        current.removeAttribute('data-hover-title')
      }
    }
    const hide = () => {
      clearTimeout(timer)
      titles.disconnect()
      restoreTitle()
      current = null
      setShown(null)
    }
    // After a click, a key or scrolling it stays away until the mouse leaves. The title too, or the
    // browser's own tooltip would follow.
    const dismiss = (e: Event) => {
      if (e.type === 'pointerdown' && current && tapHint(e) === current) return
      if (!current?.matches(':hover')) return hide()
      clearTimeout(timer)
      setShown(null)
    }
    const show = (target: HTMLElement) => {
      if (isWorthShowing(target)) setShown({ text: labelOf(target), rect: target.getBoundingClientRect() })
    }
    const tap = (e: MouseEvent) => {
      const target = tapHint(e)
      if (!target) return
      if (target !== current) {
        hide()
        take(target)
      }
      clearTimeout(timer)
      show(target)
    }
    const over = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      const target = targetAt(e)
      if (target === current) return
      hide()
      if (!target) return
      take(target)
      timer = setTimeout(() => {
        if (current === target && target.isConnected) show(target)
      }, target.matches(CONTROL) || isField(target) ? DELAY_MS : TEXT_DELAY_MS)
    }
    // Within the same parent, only moving tells that the mouse came to a greyed-out one or left it.
    const move = (e: PointerEvent) => {
      if (current?.matches(':disabled, [aria-disabled="true"]') || greyedOutAt(e)) over(e)
    }
    // Reaching a control with the keyboard shows its label at once, until focus moves on. Only
    // after a key press: dialogs and sheets move focus themselves when they open, which isn't that.
    // Not for fields, where it would cover what's around them while typing.
    let byKeyboard = false
    const key = (e: KeyboardEvent) => { if (e.key === 'Tab' || e.key.startsWith('Arrow')) byKeyboard = true }
    const point = () => { byKeyboard = false }
    const focus = (e: FocusEvent) => {
      const target = findTarget(e.target)
      if (!byKeyboard || !target || !target.matches(CONTROL) || !target.matches(':focus-visible')) return
      hide()
      take(target)
      show(target)
    }
    const blur = () => { if (current?.matches(':focus-visible')) hide() }
    const out = (e: PointerEvent) => {
      if (current && !(e.relatedTarget instanceof Node && current.contains(e.relatedTarget))) hide()
    }
    document.addEventListener('pointerover', over)
    document.addEventListener('pointermove', move)
    document.addEventListener('pointerout', out)
    document.addEventListener('keydown', key)
    document.addEventListener('pointerdown', point)
    document.addEventListener('focusin', focus)
    document.addEventListener('focusout', blur)
    document.addEventListener('click', tap)
    document.addEventListener('pointerdown', dismiss, true)
    document.addEventListener('keydown', dismiss, true)
    window.addEventListener('scroll', dismiss, true)
    window.addEventListener('blur', hide)
    return () => {
      hide()
      document.removeEventListener('pointerover', over)
      document.removeEventListener('pointermove', move)
      document.removeEventListener('pointerout', out)
      document.removeEventListener('keydown', key)
      document.removeEventListener('pointerdown', point)
      document.removeEventListener('focusin', focus)
      document.removeEventListener('focusout', blur)
      document.removeEventListener('click', tap)
      document.removeEventListener('pointerdown', dismiss, true)
      document.removeEventListener('keydown', dismiss, true)
      window.removeEventListener('scroll', dismiss, true)
      window.removeEventListener('blur', hide)
    }
  }, [])

  // Above the control, or below it when there's no room; kept on screen sideways.
  useLayoutEffect(() => {
    if (!shown || !box.current) {
      setPosition(null)
      return
    }
    const { width, height } = box.current.getBoundingClientRect()
    const { rect } = shown
    const above = rect.top - GAP - height
    const top = above >= 4 ? above : rect.bottom + GAP
    const left = Math.max(4, Math.min(rect.left + rect.width / 2 - width / 2, window.innerWidth - width - 4))
    setPosition({ left, top })
  }, [shown])

  // One line, as wide as its text, up to the window's width (less the 4px kept clear on each
  // side). Only a label wider than that wraps, and then fills its lines. An explanation in
  // paragraphs is kept narrow enough to read.
  if (!shown) return null
  return (
    <div
      ref={box}
      role="tooltip"
      style={position ?? { left: 0, top: 0, visibility: 'hidden' }}
      className={cn('pointer-events-none fixed z-[70] w-max max-w-[calc(100vw-0.5rem)] rounded-md bg-foreground px-2 py-1 text-xs wrap-anywhere text-background animate-in fade-in-0', shown.text.includes('\n') && 'max-w-80 whitespace-pre-line')}
    >
      {shown.text}
    </div>
  )
}
