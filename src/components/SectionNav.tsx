import { useLayoutEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const SLIDE_MS = 150

// A page's section buttons, as on Settings, Add and RSS: the open one in bold with a line below it.
// Narrow buttons, so Settings' nine fit in two rows on a phone.
export function SectionNav<I extends string>({ label, sections, current, onChange, className }: {
  label: string
  sections: readonly { id: I; title: string }[]
  current: I
  onChange: (id: I) => void
  className?: string
}) {
  const lines = useRef(new Map<I, HTMLSpanElement>())
  const shown = useRef(current)
  // Each button has its own line, so it stays in place when the row wraps or the text changes. On a
  // switch the new one starts where the old one is and slides over, within a row only: across rows
  // it would run through the names.
  useLayoutEffect(() => {
    const from = lines.current.get(shown.current)
    const to = lines.current.get(current)
    shown.current = current
    if (!from || !to || from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    // Where the old line is right now, also halfway through its own slide.
    const start = from.getBoundingClientRect()
    for (const line of [from, to]) line.getAnimations?.().forEach(animation => animation.cancel())
    const end = to.getBoundingClientRect()
    if (Math.abs(start.top - end.top) > 1) return
    const middle = (box: DOMRect) => box.left + box.width / 2
    to.animate?.([
      { width: `${start.width}px`, translate: `${middle(start) - middle(end)}px` },
      { width: `${end.width}px`, translate: '0px' },
    ], { duration: SLIDE_MS, easing: 'ease-out' })
  }, [current])

  return (
    <nav aria-label={label} className={cn('flex flex-wrap gap-0.5', className)}>
      {sections.map(({ id, title }) => {
        const open = current === id
        return (
          <Button key={id} size="sm" variant="ghost" className={cn('px-2', !open && 'text-muted-foreground')} aria-current={open ? 'page' : undefined} onClick={() => onChange(id)}>
            <span className="relative grid h-full items-center justify-items-center">
              {/* Both weights keep their room, so nothing moves on a switch: in some fonts, as Arabic's,
                  the bold name is the narrower one. The one not shown isn't read out. */}
              <span aria-hidden={open} className={cn('col-start-1 row-start-1', open && 'invisible')}>{title}</span>
              <span aria-hidden={!open} className={cn('col-start-1 row-start-1 font-semibold', !open && 'invisible')}>{title}</span>
              <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center">
                <span
                  ref={(line) => { if (line) lines.current.set(id, line); else lines.current.delete(id) }}
                  className={cn('h-0.5 w-full shrink-0 rounded-full bg-primary', !open && 'invisible')}
                />
              </span>
            </span>
          </Button>
        )
      })}
    </nav>
  )
}
