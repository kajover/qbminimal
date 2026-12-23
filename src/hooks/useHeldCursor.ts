import { useCallback, useEffect, useRef } from 'react'
import { holdCursor } from '@/lib/dragCursor'

// holdCursor for a part that can go away in the middle of a drag (Esc closes the details, a filter
// hides the torrent): the end of the drag then never arrives, and the cursor stayed everywhere.
export function useHeldCursor(cursor: string) {
  const release = useRef<(() => void) | null>(null)
  const letGo = useCallback(() => {
    release.current?.()
    release.current = null
  }, [])
  const hold = useCallback(() => { release.current = holdCursor(cursor) }, [cursor])
  useEffect(() => letGo, [letGo])
  return { hold, letGo }
}
