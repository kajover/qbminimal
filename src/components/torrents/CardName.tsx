import { useLayoutEffect, useRef, useState } from 'react'
import { scheduleOf } from '@/lib/scheduledDelete'
import type { Torrent } from '@/types'
import { ScheduledDeleteMark } from './ScheduledDeleteMark'

// A card's name on one line, ending on the same pixel as the facts and the % below it.
// The browser's own "…" follows the last letter that fits whole, which leaves up to a letter's
// width empty before the edge. Here the name is cut by measuring, the "…" sits at the very end,
// and the space left over is spread between the letters (a fraction of a pixel each).
const MAX_SPACING = 1

let canvas: CanvasRenderingContext2D | null | undefined
function measurer(): CanvasRenderingContext2D | null {
  if (canvas === undefined) canvas = document.createElement('canvas').getContext('2d')
  return canvas
}

type Fit = { text: string, spacing: number } | null

function fit(name: string, text: HTMLElement, line: HTMLElement): Fit {
  const ctx = measurer()
  if (!ctx) return null
  const style = getComputedStyle(text)
  ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
  // From where the name starts to the line's other end: a name can be in either direction.
  const [lineBox, textBox] = [line.getBoundingClientRect(), text.getBoundingClientRect()]
  const room = style.direction === 'rtl' ? textBox.right - lineBox.left : lineBox.right - textBox.left
  if (room <= 0 || ctx.measureText(name).width <= room + 0.5) return null
  const ellipsis = ctx.measureText('…').width
  const letters = Array.from(name)
  // The longest start of the name that fits with the "…".
  let low = 0
  let high = letters.length
  while (low < high) {
    const mid = Math.ceil((low + high) / 2)
    if (ctx.measureText(letters.slice(0, mid).join('')).width + ellipsis <= room) low = mid
    else high = mid - 1
  }
  const kept = letters.slice(0, low).join('').trimEnd()
  const count = Array.from(kept).length
  const left = room - ellipsis - ctx.measureText(kept).width
  return { text: kept, spacing: count ? Math.min(Math.max(left, 0) / count, MAX_SPACING) : 0 }
}

export function CardName({ torrent }: { torrent: Torrent }) {
  const name = torrent.name
  // Its clock takes room from the name.
  const marked = scheduleOf(torrent) !== null
  const lineRef = useRef<HTMLParagraphElement>(null)
  const textRef = useRef<HTMLSpanElement>(null)
  const [cut, setCut] = useState<Fit>(null)

  useLayoutEffect(() => {
    const line = lineRef.current
    const text = textRef.current
    if (!line || !text) return
    const measure = () => {
      const next = fit(name, text, line)
      setCut(previous => previous?.text === next?.text && previous?.spacing === next?.spacing ? previous : next)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(line)
    // The measure needs the app's font, which may still be loading.
    document.fonts?.addEventListener('loadingdone', measure)
    return () => {
      observer.disconnect()
      document.fonts?.removeEventListener('loadingdone', measure)
    }
  }, [name, marked])

  // Until measured (or without a canvas), the browser's own "…" stands in.
  return (
    <p ref={lineRef} dir="auto" className="own-direction-line flex w-0 min-w-full items-center text-sm font-medium" title={name}>
      <ScheduledDeleteMark torrent={torrent} />
      <span ref={textRef} aria-hidden={cut ? true : undefined} className="min-w-0 truncate" style={cut ? { letterSpacing: `${cut.spacing}px`, textOverflow: 'clip' } : undefined}>
        {cut ? cut.text : name}
      </span>
      {cut && <span aria-hidden className="ms-auto shrink-0">…</span>}
      {cut && <span className="sr-only">{name}</span>}
    </p>
  )
}
