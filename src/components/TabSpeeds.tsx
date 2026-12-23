import { useEffect } from 'react'
import { useTotalSpeeds } from '@/hooks/useApi'
import { useDisplayOption } from '@/lib/displayOptions'
import { formatBytes } from '@/lib/format'

// The download and upload speed as the browser tab's title, when turned on in Settings. Turned off or
// signed out, the tab has its own title again.
export function TabSpeeds() {
  return useDisplayOption('tabSpeeds') ? <SpeedTitle /> : null
}

function SpeedTitle() {
  const { data: speeds } = useTotalSpeeds()
  const title = speeds && `↓ ${formatBytes(speeds.down)}/s ↑ ${formatBytes(speeds.up)}/s`
  useEffect(() => {
    if (title) document.title = title
  }, [title])
  useEffect(() => {
    const own = 'qBittorrent'
    return () => { document.title = own }
  }, [])
  return null
}
