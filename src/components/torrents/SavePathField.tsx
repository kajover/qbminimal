import type { ReactNode } from 'react'
import { Label } from '@/components/ui/label'
import { useCategories, usePreferences } from '@/hooks/useApi'
import { defaultDownloadPath, defaultSavePath, type AddTorrentOptions } from '@/lib/addTorrent'
import { recentPaths } from '@/lib/recentPaths'
import { FreeSpaceHint } from './FreeSpaceHint'
import { PathInput } from './PathInput'
import { t } from '@/i18n'

// `aside` sits at the end of the label's line, so a note that loads later doesn't move the form.
// Beside another field, a label that wraps to more lines keeps the fields on one level: the
// label stays on top and the field at the bottom of the row.
export function Field({ label, htmlFor, aside, children }: { label: string; htmlFor: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col justify-between gap-1">
      <div className="flex items-baseline justify-between gap-2">
        <Label htmlFor={htmlFor} className="text-xs text-muted-foreground">{label}</Label>
        {aside}
      </div>
      <div className="space-y-1">{children}</div>
    </div>
  )
}

// The save path, suggesting the last ones used and the categories' folders. Empty, it shows where
// qBittorrent puts the torrent by itself. Automatic management always does that, whatever is typed.
export function SavePathField({ id, value, onChange, category, autoTMM }: { id: string; value: string; onChange: (value: string) => void; category: string; autoTMM: AddTorrentOptions['autoTMM'] }) {
  const { data: prefs } = usePreferences()
  const { data: categories } = useCategories()
  const defaultPath = defaultSavePath(prefs, category, categories?.[category]?.savePath, autoTMM)
  const automatic = autoTMM === 'true'
  const known = [...recentPaths(), defaultPath, ...Object.values(categories ?? {}).map(({ savePath }) => savePath ?? '').sort()]
  return (
    <Field label={t('Save path (blank = default)')} htmlFor={id} aside={<FreeSpaceHint path={(!automatic && value.trim()) || defaultPath} />}>
      <PathInput id={id} disabled={automatic} value={automatic ? '' : value} onChange={onChange} placeholder={defaultPath} known={known} />
    </Field>
  )
}

// The folder for incomplete files, once they're to be kept apart. Empty, it shows qBittorrent's choice.
export function DownloadPathField({ id, value, onChange, category, autoTMM }: { id: string; value: string; onChange: (value: string) => void; category: string; autoTMM: AddTorrentOptions['autoTMM'] }) {
  const { data: prefs } = usePreferences()
  const { data: categories } = useCategories()
  return (
    <Field label={t('Folder for incomplete files (blank = default)')} htmlFor={id}>
      <PathInput id={id} value={value} onChange={onChange} placeholder={defaultDownloadPath(prefs, category, categories?.[category], autoTMM)} known={[]} />
    </Field>
  )
}
