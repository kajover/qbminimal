import { useEffect } from 'react'
import { useTotalSpeeds } from '@/hooks/useApi'
import { useDisplayOption } from '@/lib/displayOptions'
import { formatBytes } from '@/lib/format'

const OWN_TITLE = 'qBittorrent'

// The download and upload speed as the browser tab's title, when turned on in Settings. Turned off or
// signed out, the tab has its own title again.
export function TabSpeeds() {
  return useDisplayOption('tabSpeeds') ? <SpeedTitle /> : null
}

function SpeedTitle() {
  const { data: speeds, isError } = useTotalSpeeds()
  // While qBittorrent can't be reached there are no speeds, rather than the last ones.
  const title = !isError && speeds && `↓ ${formatBytes(speeds.down)}/s ↑ ${formatBytes(speeds.up)}/s`
  useEffect(() => {
    document.title = title || OWN_TITLE
  }, [title])
  useEffect(() => () => { document.title = OWN_TITLE }, [])
  return null
}
