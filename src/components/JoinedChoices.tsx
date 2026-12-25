import { useLayoutEffect, useRef } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

const SLIDE_MS = 180

// A few choices as one control, such as the theme: the highlight slides to the one chosen. As tall as
// the other buttons, and only as wide as its names. Where they don't all fit in a row, they wrap.
export function JoinedChoices<V extends string | boolean>({ label, options, current, icons = true, onChange }: {
  label: string
  options: readonly { value: V; label: string; icon: LucideIcon }[]
  current: V
  // Off where the names alone fit in a row.
  icons?: boolean
  onChange: (value: V) => void
}) {
  const marks = useRef(new Map<V, HTMLSpanElement>())
  const shown = useRef(current)
  // Each choice has its own highlight, so it stays in place when the text or its size changes. On a
  // switch the new one starts where the old one is and slides over, within a row only.
  useLayoutEffect(() => {
    const from = marks.current.get(shown.current)
    const to = marks.current.get(current)
    shown.current = current
    if (!from || !to || from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    // Where the old one is right now, also halfway through its own slide.
    const start = from.getBoundingClientRect()
    for (const mark of [from, to]) mark.getAnimations?.().forEach(animation => animation.cancel())
    const end = to.getBoundingClientRect()
    if (Math.abs(start.top - end.top) > 1) return
    const { left, right } = getComputedStyle(to)
    to.animate?.([
      { left: `${start.left - end.left + parseFloat(left)}px`, right: `${end.right - start.right + parseFloat(right)}px` },
      { left, right },
    ], { duration: SLIDE_MS, easing: 'ease-out' })
  }, [current])

  return (
    // Its own layer, so the highlight slides below the names.
    <div role="group" aria-label={label} className="isolate flex flex-wrap justify-end rounded-lg bg-muted">
      {options.map(({ value, label: name, icon: Icon }) => {
        const chosen = current === value
        return (
          <button
            key={String(value)}
            type="button"
            aria-pressed={chosen}
            onClick={() => onChange(value)}
            className={cn('relative flex h-8 items-center gap-1 rounded-lg px-2.5 text-sm font-medium whitespace-nowrap outline-hidden focus-visible:ring-[3px] focus-visible:ring-ring/50', !chosen && 'text-muted-foreground hover:text-foreground')}
          >
            <span
              aria-hidden
              ref={(mark) => { if (mark) marks.current.set(value, mark); else marks.current.delete(value) }}
              className={cn('absolute inset-0.5 -z-1 rounded-md border bg-card dark:border-input dark:bg-muted-hover', !chosen && 'invisible')}
            />
            {icons && <Icon aria-hidden className="size-3.5 shrink-0" />}
            {name}
          </button>
        )
      })}
    </div>
  )
}
