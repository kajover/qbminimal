import { useState } from 'react'
import { NO_AUTOFILL } from '@/lib/noAutofill'
import { FolderOpen } from 'lucide-react'
import { BannedPeers } from '@/components/BannedPeers'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Input, Textarea } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { isApiAtLeast } from '@/lib/apiVersion'
import type { PrefDef } from '@/lib/preferences'
import { useBuildInfo } from '@/hooks/useApi'
import { ApiKeyField, CookiesEditor, InterfaceAddressField, NetworkInterfaceField, ScanDirsEditor, ShutdownButton, TestEmailButton, TrackerUrlList } from './CustomFields'
import { FolderPicker } from './FolderPicker'
import { t } from '@/i18n'

// Drop-downs and numbers sit at the end of their row, as the switches do, only as wide as they need.
const AT_END = 'ms-auto max-w-full'
const selectClass = 'border-input dark:bg-input/30 h-9 w-auto max-w-full rounded-md border bg-transparent px-2 text-sm enabled:hover:bg-accent dark:enabled:hover:bg-input/70 disabled:opacity-50'

interface PreferenceFieldProps {
  def: PrefDef
  value: unknown
  // The current value of any other preference, edited or not.
  getValue: (key: string) => unknown
  onChange: (value: unknown) => void
  // Changes several preferences at once, as a time of day does.
  onEdit: (changes: Record<string, unknown>) => void
  disabled: boolean
  hasUnsavedChanges: boolean
}

// A time of day, stored as an hour and a minute.
function TimeField({ id, def, minutes, getValue, onEdit, disabled }: { id: string; def: PrefDef; minutes: string } & Pick<PreferenceFieldProps, 'getValue' | 'onEdit' | 'disabled'>) {
  const parts = [def.key, minutes].map(key => String(getValue(key) ?? ''))
  return (
    <Input
      id={id}
      type="time"
      aria-label={def.label}
      // Empty while a part of it is missing.
      value={parts.includes('') ? '' : parts.map(part => part.padStart(2, '0')).join(':')}
      disabled={disabled}
      onChange={(e) => { const [hour = '', minute = ''] = e.target.value.split(':'); onEdit({ [def.key]: hour, [minutes]: minute }) }}
      // iPhone Safari's own is taller, narrower and centered.
      className="h-9 w-auto min-w-28 appearance-none [&::-webkit-date-and-time-value]:text-start"
      wrapperClassName="w-auto"
    />
  )
}

export function PreferenceField({ def, value, getValue, onChange, onEdit, disabled, hasUnsavedChanges }: PreferenceFieldProps) {
  const [picking, setPicking] = useState(false)
  const id = `pref-${def.key}`
  const libtorrent = useBuildInfo().data?.libtorrent
  const help = def.help && <p className="text-xs text-muted-foreground">{def.help}</p>

  if (def.type === 'bool') {
    return (
      // An iOS-style switch at the end of the row, as in Apple's Settings.
      <div className={`flex items-center justify-between gap-3 ${disabled ? 'opacity-60' : ''}`}>
        {/* A long word breaks rather than pushing the switch out of line. */}
        <div className="min-w-0 space-y-0.5 hyphens-auto wrap-break-word">
          <Label htmlFor={id} className="text-sm font-normal">{def.label}</Label>
          {help}
        </div>
        <Switch id={id} checked={!!value} disabled={disabled} onCheckedChange={onChange} />
      </div>
    )
  }

  const name = `${def.until ? t('Time') : def.label}${def.unit ? ` (${def.unit})` : ''}`
  // A list with its own fields and buttons has no one field to point at: it's a named group.
  const grouped = def.type === 'custom' && ['scanDirs', 'apiKey', 'trackerUrlList', 'bannedPeers', 'cookies'].includes(def.custom ?? '')
  const label = grouped
    ? <p id={`${id}-name`} className="text-sm leading-none">{name}</p>
    : <Label htmlFor={id} className="text-sm font-normal">{name}</Label>

  let control
  // In the same row as the label, or below it across the card for paths, texts and lists.
  let beside = def.type === 'select' || def.type === 'int' || def.type === 'number'
  if (def.minutes) {
    const field = { getValue, onEdit, disabled }
    control = <TimeField id={id} def={def} minutes={def.minutes} {...field} />
    // Its end stands in the same row.
    if (def.until?.minutes) {
      control = (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {control}
          <span aria-hidden>–</span>
          <TimeField id={`pref-${def.until.key}`} def={def.until} minutes={def.until.minutes} {...field} />
        </div>
      )
    }
  } else switch (def.type) {
    case 'select':
      control = (
        <select id={id} value={value === undefined || value === null ? '' : String(value)} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={selectClass}>
          {value !== undefined && !def.options?.some(o => String(o.value) === String(value)) && <option value={String(value)}>{String(value)}</option>}
          {def.options?.filter(o => !o.libtorrent || String(o.value) === String(value) || isApiAtLeast(String(libtorrent), o.libtorrent)).map(option => <option key={String(option.value)} value={String(option.value)}>{option.label}</option>)}
        </select>
      )
      break
    case 'textarea':
      control = (
        <Textarea id={id} rows={3} value={String(value ?? '')} disabled={disabled} onChange={(e) => onChange(e.target.value)} className="text-sm disabled:opacity-50" />
      )
      break
    case 'path':
    case 'file':
      control = (
        <div className="flex gap-2">
          <Input id={id} {...NO_AUTOFILL} value={String(value ?? '')} disabled={disabled} onChange={(e) => onChange(e.target.value)} className="h-9" />
          <Button type="button" size="icon" variant="outline" className="size-9 shrink-0" aria-label={t('Browse for {label}', { label: def.label })} title={t('Browse')} disabled={disabled} onClick={() => setPicking(true)}>
            <FolderOpen className="size-4" />
          </Button>
          {picking && (
            <FolderPicker open onOpenChange={setPicking} mode={def.type === 'path' ? 'dirs' : 'all'} start={String(value || '/')} onPick={(path) => onChange(path)} />
          )}
        </div>
      )
      break
    case 'custom':
      switch (def.custom) {
        case 'scanDirs':
          control = <ScanDirsEditor value={value} onChange={onChange} disabled={disabled} />
          break
        case 'webUiPassword':
          control = <Input id={id} type="password" {...NO_AUTOFILL} autoComplete="new-password" placeholder={t('Leave blank to keep the current one')} value={String(value ?? '')} disabled={disabled} onChange={(e) => onChange(e.target.value)} className="h-9" />
          break
        case 'apiKey':
          control = <ApiKeyField value={value} />
          break
        case 'networkInterface':
          beside = true
          control = <NetworkInterfaceField id={id} value={value} onChange={onChange} disabled={disabled} />
          break
        case 'interfaceAddress':
          beside = true
          control = <InterfaceAddressField id={id} value={value} iface={String(getValue('current_network_interface') ?? '')} onChange={onChange} disabled={disabled} />
          break
        case 'testEmail':
          return <TestEmailButton disabled={disabled} unsaved={hasUnsavedChanges} />
        case 'shutdown':
          return <ShutdownButton />
        case 'trackerUrlList':
          control = <TrackerUrlList value={value} />
          break
        case 'bannedPeers':
          control = <BannedPeers />
          break
        case 'cookies':
          control = <CookiesEditor />
          break
      }
      break
    default:
      control = (
        <Input
          id={id}
          type={def.type === 'password' ? 'password' : def.type === 'int' || def.type === 'number' ? 'number' : 'text'}
          {...NO_AUTOFILL}
          autoComplete={def.type === 'password' ? 'new-password' : 'off'}
          placeholder={def.type === 'password' && value === undefined ? t('Leave blank to keep the current one') : undefined}
          min={def.min}
          max={def.max}
          step={def.type === 'number' || def.scale ? 'any' : def.type === 'int' ? 1 : undefined}
          value={value === undefined || value === null ? '' : String(value)}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className={beside ? 'h-9 w-28' : 'h-9'}
        />
      )
  }

  if (beside) {
    return (
      <div className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 ${disabled ? 'opacity-60' : ''}`}>
        {/* Beside the two times there's room for their short label only as it is. */}
        <div className={`min-w-0 space-y-0.5 hyphens-auto wrap-break-word ${def.until ? 'flex-auto' : 'flex-1 basis-40'}`}>
          {label}
          {help}
        </div>
        <div className={AT_END}>{control}</div>
      </div>
    )
  }

  return (
    <div role={grouped ? 'group' : undefined} aria-labelledby={grouped ? `${id}-name` : undefined} className={`space-y-1.5 ${disabled ? 'opacity-60' : ''}`}>
      {label}
      {control}
      {help}
    </div>
  )
}
