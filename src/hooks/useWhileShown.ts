import { useCallback, useEffect, useRef } from 'react'

// Runs something only while the part that asked for it is still shown. A dialog closed while
// qBittorrent was slow to answer would otherwise close the one opened since, with what was typed in it.
export function useWhileShown() {
  const shown = useRef(false)
  useEffect(() => {
    shown.current = true
    return () => { shown.current = false }
  }, [])
  return useCallback((run: () => void) => { if (shown.current) run() }, [])
}
