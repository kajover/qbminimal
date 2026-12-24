import { useSyncExternalStore } from 'react'
import { formatDateTime, formatShortTime } from '@/lib/format'
import { createSignal } from '@/lib/signal'

// One clock for every time on the page, running only while one shows.
const minutes = createSignal()
let shown = 0
let timer: ReturnType<typeof setInterval> | undefined
function onMinute(listener: () => void) {
  const stop = minutes.subscribe(listener)
  if (shown++ === 0) timer = setInterval(minutes.notify, 30_000)
  return () => {
    stop()
    if (--shown === 0) clearInterval(timer)
  }
}

// A time in short, "2h" or "Dec 23", with the exact one on hover. It counts on
// by itself, drawn again only when its text changes.
export function ShortTime({ seconds }: { seconds: number | undefined }) {
  const text = useSyncExternalStore(onMinute, () => formatShortTime(seconds))
  if (text === '-') return text
  // Its own direction, so "2 س" reads right in a cell that runs left to right.
  return <time dir="auto" className="tabular-nums" dateTime={new Date(seconds! * 1000).toISOString()} title={formatDateTime(seconds)}>{text}</time>
}
