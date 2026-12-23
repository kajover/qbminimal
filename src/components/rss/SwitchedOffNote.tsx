import { usePreferences } from '@/hooks/useApi'
import { t } from '@/i18n'

// qBittorrent starts with both of these off: feeds aren't fetched and rules download nothing, though
// everything here can be set up.
export function SwitchedOffNote({ of }: { of: 'feeds' | 'rules' }) {
  const { data: prefs } = usePreferences()
  if (prefs?.[of === 'feeds' ? 'rss_processing_enabled' : 'rss_auto_downloading_enabled'] !== false) return null
  return (
    <p className="px-1 pt-2 text-sm text-amber-700 dark:text-amber-400">
      {of === 'feeds' ? t('Fetching feeds is off. Turn it on in Settings > RSS.') : t('Automatic downloading is off. Turn it on in Settings > RSS.')}
    </p>
  )
}
