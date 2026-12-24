import { useEffect, useState } from 'react'
import { cn } from '@/lib/utils'

// Well past the slide's end in index.css (.count-up, .count-down), as it starts late on a busy page.
const SLIDE = 500

// A small number that slides in briefly when it changes: up when it grew, down when it shrank. Not
// when it first shows. Only for counts that change rarely or by what the user does, never for what
// changes on every refresh. Only the drawing moves, so the number is as wide as plain text and what's
// beside it stays put. There's one number at a time, always the newest, so nothing waits in a queue.
export function SlidingCount({ count }: { count: number }) {
  const [shown, setShown] = useState({ count, change: 0, slide: '' })
  if (shown.count !== count) setShown({ count, change: shown.change + 1, slide: count > shown.count ? 'count-up' : 'count-down' })
  // Taken off afterwards: a number hidden for a while, as under the pointer in a section's title,
  // would slide again when it comes back.
  useEffect(() => {
    if (!shown.change) return
    const timer = setTimeout(() => setShown(now => ({ ...now, slide: '' })), SLIDE)
    return () => clearTimeout(timer)
  }, [shown.change])
  // A new element for each change starts the slide over. The pointer goes to what's around it, which stays.
  return <span key={shown.change} className={cn('pointer-events-none inline-block', shown.slide)}>{count}</span>
}

// The same for a number inside a translated text, such as "3 new".
export function SlidingCountText({ text, count }: { text: string; count: number }) {
  const at = text.indexOf(String(count))
  if (at < 0) return text
  return <>{text.slice(0, at)}<SlidingCount count={count} />{text.slice(at + String(count).length)}</>
}
