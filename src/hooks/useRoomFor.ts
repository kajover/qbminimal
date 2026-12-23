import { useCallback, useState } from 'react'
import { useMediaQuery } from './useMediaQuery'

// Whether the element this ref is put on is at least so many rem wide. The window's width says little
// about a panel that shares it with the menu and the filters.
export function useRoomFor(rem: number) {
  const [wide, setWide] = useState<boolean | null>(null)
  const window = useMediaQuery(`(min-width: ${rem}rem)`)
  const ref = useCallback((element: HTMLElement | null) => {
    if (!element) return
    const measure = () => {
      // Hidden, it has no width and shows nothing either.
      if (element.clientWidth) setWide(element.clientWidth >= rem * parseFloat(getComputedStyle(document.documentElement).fontSize))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [rem])
  return [ref, wide ?? window] as const
}
