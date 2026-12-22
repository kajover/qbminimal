import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'

// A long list whose rows differ in height, as names wrap and phones open a row's details below it.
// The rows are drawn in chunks, and only the chunks near the window have theirs: the others are an
// empty box as tall as they were, so a torrent with thousands of files opens and scrolls like a
// small one. Works whatever scrolls the list: a box around it, the details sheet or the window.
// (The torrent table's rows are all the same height, and simpler: see useRowWindow.)
const CHUNK = 25
// Lists up to this many chunks draw every row.
const ALL_CHUNKS_UP_TO = 4
// How far past the window rows are drawn: at least a screen, so a list moving with a sheet or panel
// that opens or grows needs nothing new.
const AHEAD = 1000
// Until rows are measured: one line of small text and its buttons.
const ROW_HEIGHT = 32

interface View {
  // The chunks drawn, `to` not included, and one more kept for the focus or a form in it.
  from: number
  to: number
  keep: number
  // How tall each chunk was when it was last drawn, with this many rows.
  heights: ReadonlyMap<number, { rows: number; height: number }>
  // A row's usual height, for chunks not drawn yet.
  row: number | null
}

// Drawn again only when its rows or how they're drawn change, not as the list scrolls.
const Rows = memo(function Rows<T>({ rows, render }: { rows: readonly T[]; render: (row: T) => ReactNode }) {
  return <>{rows.map(render)}</>
}) as <T>(props: { rows: readonly T[]; render: (row: T) => ReactNode }) => ReactNode

export function WindowedRows<T>({ rows, render, className, role }: { rows: readonly T[]; render: (row: T) => ReactNode; className?: string; role?: 'list' }) {
  const box = useRef<HTMLDivElement>(null)
  const chunks = useMemo(() => Array.from({ length: Math.ceil(rows.length / CHUNK) }, (_, i) => rows.slice(i * CHUNK, (i + 1) * CHUNK)), [rows])
  const windowed = chunks.length > ALL_CHUNKS_UP_TO
  const [view, setView] = useState<View>({ from: 0, to: 2, keep: -1, heights: new Map(), row: null })

  const measure = () => {
    // Nothing to measure while it isn't shown.
    if (!windowed || !box.current?.getClientRects().length) return
    const ahead = Math.max(AHEAD, window.innerHeight)
    const boxes = [...box.current.children]
    const places = boxes.map(chunk => chunk.getBoundingClientRect())
    const from = places.filter(place => place.bottom <= -ahead).length
    const to = Math.max(from, places.filter(place => place.top < window.innerHeight + ahead).length)
    // A chunk with the focus, or a name being changed in it, stays while scrolled away.
    const keep = boxes.findIndex(chunk => chunk.childElementCount > 0 && (chunk.contains(document.activeElement) || chunk.querySelector('form')))
    setView((current) => {
      if (current.from === from && current.to === to && current.keep === keep) return current
      const heights = new Map(current.heights)
      let total = 0
      let count = 0
      boxes.forEach((chunk, i) => {
        if (!chunk.childElementCount || !chunks[i]) return
        heights.set(i, { rows: chunks[i].length, height: places[i].height })
        total += places[i].height
        count += chunks[i].length
      })
      return { from, to, keep, heights, row: current.row ?? (count ? total / count : null) }
    })
  }
  // After every drawing: chunks just drawn can be shorter than expected and leave room for more.
  useLayoutEffect(measure)
  const latest = useRef(measure)
  useEffect(() => { latest.current = measure })
  useEffect(() => {
    if (!windowed || !box.current) return
    const onMove = () => latest.current()
    // Scrolling doesn't bubble, but every scroll box's passes here first on its way down.
    window.addEventListener('scroll', onMove, { capture: true, passive: true })
    window.addEventListener('resize', onMove)
    const observer = new ResizeObserver(onMove)
    observer.observe(box.current)
    return () => {
      window.removeEventListener('scroll', onMove, { capture: true })
      window.removeEventListener('resize', onMove)
      observer.disconnect()
    }
  }, [windowed])

  const heightOf = (i: number) => {
    const known = view.heights.get(i)
    return known?.rows === chunks[i].length ? known.height : chunks[i].length * (view.row ?? ROW_HEIGHT)
  }
  return (
    <div ref={box} role={role} className={className}>
      {chunks.map((chunk, i) => {
        const drawn = !windowed || (i >= view.from && i < view.to) || i === view.keep
        return drawn
          ? <div key={i} role={role && 'presentation'}><Rows rows={chunk} render={render} /></div>
          : <div key={i} aria-hidden style={{ height: heightOf(i) }} />
      })}
    </div>
  )
}
