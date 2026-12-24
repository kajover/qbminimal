import { useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react'
import { SectionNav } from '@/components/SectionNav'
import { SearchInput } from '@/components/SearchInput'
import { findSettings, type FoundSetting } from '@/lib/settingsSearch'
import { withKeys } from '@/lib/shortcutKeys'
import { WIDE } from '@/lib/pageScroll'
import { useTheme, type Theme } from '@/lib/theme'
import { ALargeSmall, AppWindow, Captions, Check, Contrast, ExternalLink, Gauge, Info, Languages, Monitor, Moon, Paintbrush, Palette, PanelLeft, Rainbow, Sun, Undo2, VenetianMask, type LucideIcon } from 'lucide-react'
import { Tooltip } from '@/components/ui/tooltip'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { setIncognito, useIncognito } from '@/lib/incognito'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { UpdateCheck } from './UpdateCheck'
import { useApiFeature, useAppVersion, useBuildInfo, usePreferences, useProcessInfo, useSavePreferences, useWebApiVersion } from '@/hooks/useApi'
import { formatDuration } from '@/lib/format'
import { reportFailure, toast } from '@/hooks/use-toast'
import { PREFERENCE_SECTIONS, getChangedPreferences, getSupportedPrefs, switchedOff, toFormValue, type PrefDef } from '@/lib/preferences'
import { PreferenceField } from './PreferenceField'
import { PageHeader } from '@/components/PageHeader'
import { NativeSelect } from '@/components/NativeSelect'
import { BrowserSettings } from './BrowserSettings'
import { Switch } from '@/components/ui/switch'
import { setDisplayOption, useDisplayOption, type DisplayOption } from '@/lib/displayOptions'
import { chosenTextSize, setTextSize, TEXT_SIZES, type TextSize } from '@/lib/textSize'
import { changedLanguage, chosenLanguage, currentLanguage, LANGUAGES, qbittorrentLocale, setLanguage, t, type LanguageChoice } from '@/i18n'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { qbitClient } from '@/lib/api'
import { changeRemembered, remembered, useRemembered } from '@/hooks/useRemembered'
import { englishNeedsRestart } from '@/lib/updates'

// System is the default, so it comes first.
const themeOptions: { value: Theme; label: string; icon: typeof Monitor }[] = [
  { value: 'system', get label() { return t('System') }, icon: Monitor },
  { value: 'light', get label() { return t('Light') }, icon: Sun },
  { value: 'dark', get label() { return t('Dark') }, icon: Moon },
]

// Each row under Appearance is as tall as its tallest, a drop-down, so the rows are evenly spaced
// whether they hold buttons, a drop-down or a switch. A control that wraps below its label stays
// at the row's end, like the theme's buttons: the right, or the left in a right-to-left language.
// The second child is the control; a switch reads it from --switch-start (see index.css).
const ROW = 'flex min-h-9 flex-wrap items-center justify-between gap-2 [&>:nth-child(2)]:ms-auto [&>:nth-child(2)]:[--switch-start:auto]'

// A row of choices, such as the theme: at the end of its row, and compact enough to stay beside
// its label on a phone.
const CHOICES = 'ms-auto flex flex-wrap justify-end gap-1'
// The chosen one has the edge of a selected card, as wide as the others' outline, so nothing moves on a click.
const choice = (chosen: boolean) => cn('gap-1 rounded-md has-[>svg]:px-2', chosen && 'border-primary bg-secondary hover:bg-secondary dark:border-primary dark:bg-secondary dark:hover:bg-secondary')

// Torrents' statuses and speeds in color, or plain.
const colorOptions: { value: boolean; label: string; icon: typeof Monitor }[] = [
  { value: true, get label() { return t('Colored') }, icon: Rainbow },
  { value: false, get label() { return t('Monochrome') }, icon: Contrast },
]

const textSizeLabels: Record<TextSize, string> = {
  get small() { return t('Small') },
  get default() { return t('Default') },
  get large() { return t('Large') },
  get larger() { return t('Larger') },
}

const SECTIONS = [{ id: 'app', get title() { return t('App') } }, ...PREFERENCE_SECTIONS.map(section => ({ id: section.id, get title() { return section.title } }))]

// An option's name with its icon in front, as each of the App options shows it.
function IconLabel({ htmlFor, icon: Icon, children }: { htmlFor?: string; icon: LucideIcon; children: ReactNode }) {
  return (
    <Label htmlFor={htmlFor} className="flex items-center gap-2">
      <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      {children}
    </Label>
  )
}

// An on/off choice from lib/displayOptions, which applies it to the page at once.
function OptionSwitch({ option, label, icon, className }: { option: DisplayOption; label: string; icon: LucideIcon; className?: string }) {
  const on = useDisplayOption(option)
  const id = `option-${option}`
  return (
    <div data-setting={id} className={cn('mt-3', ROW, className)}>
      <IconLabel htmlFor={id} icon={icon}>{label}</IconLabel>
      <Switch
        id={id}
        checked={on}
        onCheckedChange={(checked) => setDisplayOption(option, checked)}
      />
    </div>
  )
}

// Incognito mode: made-up Linux names in place of the torrents' and their files', in this browser
// only, for screenshots or a screen others can see.
function IncognitoSwitch() {
  const on = useIncognito()
  return (
    <div data-setting="option-incognito" className={cn('mt-3', ROW)}>
      <span className="flex items-center gap-1">
        <IconLabel htmlFor="option-incognito" icon={VenetianMask}>{t('Incognito mode')}</IconLabel>
        {/* What it does: under the pointer, and on a click or tap, since phones have no pointer to rest. */}
        <Popover>
          <Tooltip label={t('Hides the real torrent and file names')}>
            <PopoverTrigger asChild>
              <Button type="button" variant="ghost" size="icon" className="size-6 text-muted-foreground" aria-label={t('What incognito mode does')}>
                <Info className="size-3.5" />
              </Button>
            </PopoverTrigger>
          </Tooltip>
          <PopoverContent className="w-auto px-2.5 py-2 text-xs">{t('Hides the real torrent and file names')}</PopoverContent>
        </Popover>
      </span>
      <Switch id="option-incognito" checked={on} onCheckedChange={setIncognito} />
    </div>
  )
}

// Whether either row of choice buttons (theme, colors) is too narrow for its label and buttons side
// by side. Then both rows put their buttons below the label, so the two always look alike.
function useStackedChoices() {
  // Set once the rows are on the page, which starts the measuring.
  const [themeRow, setThemeRow] = useState<HTMLDivElement | null>(null)
  const [colorsRow, setColorsRow] = useState<HTMLDivElement | null>(null)
  const [stacked, setStacked] = useState(false)
  useLayoutEffect(() => {
    const rows = [themeRow, colorsRow].filter((row): row is HTMLDivElement => !!row)
    if (!rows.length) return
    const tooNarrow = (row: HTMLDivElement) => {
      const [label, group] = [row.firstElementChild as HTMLElement, row.lastElementChild as HTMLElement]
      const gap = parseFloat(getComputedStyle(row).columnGap) || 0
      const buttons = [...group.children] as HTMLElement[]
      const buttonGap = parseFloat(getComputedStyle(group).columnGap) || 0
      const needed = label.offsetWidth + gap + buttons.reduce((sum, button) => sum + button.offsetWidth, 0) + buttonGap * (buttons.length - 1)
      return needed > row.clientWidth
    }
    const measure = () => setStacked(rows.some(tooNarrow))
    const observer = new ResizeObserver(measure)
    rows.forEach(row => observer.observe(row))
    measure()
    return () => observer.disconnect()
  }, [themeRow, colorsRow])
  return { themeRow: setThemeRow, colorsRow: setColorsRow, stacked }
}

// As qBittorrent's own Web UI does, a new language is qBittorrent's too: it loads it at once, so the
// messages it logs from then on are in it. Those already in the log stay as they were written.
async function changeLanguage(choice: LanguageChoice, queryClient: QueryClient) {
  await setLanguage(choice)
  // Always sent, not checked against a copy of qBittorrent's settings, which could be out of date:
  // qBittorrent itself ignores the language it already has.
  const locale = qbittorrentLocale(currentLanguage())
  const before = queryClient.getQueryData<Record<string, unknown>>(['preferences'])?.locale
  try {
    await qbitClient.setPreferences({ locale })
    await queryClient.invalidateQueries({ queryKey: ['preferences'] })
  } catch (e) {
    reportFailure(t('Couldn\'t change qBittorrent\'s language'), e)
    return
  }
  if (locale !== 'en' || typeof before !== 'string') return
  const version = await queryClient.fetchQuery({ queryKey: ['app', 'version'], queryFn: () => qbitClient.getAppVersion() }).catch(() => '')
  if (englishNeedsRestart(version, before)) toast(t('qBittorrent writes its log in English again once it restarts'))
}

function AppSection() {
  // Drawn again for a new language: the field in view, as it was left. Focused again only after
  // the keyboard picked it: phones open a focused drop-down's picker, which would show again.
  useLayoutEffect(() => {
    if (!changedLanguage()) return
    const field = document.getElementById('language')
    field?.scrollIntoView({ block: 'center' })
    const byPointer = 'pointer' in document.documentElement.dataset || matchMedia('(pointer: coarse)').matches
    if (!byPointer) field?.focus({ preventScroll: true })
  }, [])
  const queryClient = useQueryClient()
  const { theme, setTheme } = useTheme()
  const { themeRow, colorsRow, stacked } = useStackedChoices()
  const menuBar = useDisplayOption('menuBar')
  const colors = useDisplayOption('colors')
  const [textSize, setTextSizeState] = useState(chosenTextSize)
  const { data: qbittorrentVersion } = useAppVersion()
  const { data: webApiVersion } = useWebApiVersion()
  const { data: build } = useBuildInfo()
  const { data: process } = useProcessInfo()
  // Read once when the page opens, which is precise enough for an uptime.
  const [now] = useState(() => Math.floor(Date.now() / 1000))

  const about: [string, string | undefined][] = [
    // Plain numbers, like the other versions here.
    ['qbminimal', __APP_VERSION__],
    ['qBittorrent', qbittorrentVersion?.replace(/^v/, '')],
    ['Web API', webApiVersion],
    [t('Running for'), process?.launch_time ? formatDuration(now - process.launch_time) : undefined],
    [t('Platform'), build ? t('{platform}, {bitness}-bit', { platform: build.platform, bitness: build.bitness }) : undefined],
    ['libtorrent', build?.libtorrent as string | undefined],
    ['Qt', build?.qt as string | undefined],
    ['Boost', build?.boost as string | undefined],
    ['OpenSSL', build?.openssl as string | undefined],
    ['zlib', build?.zlib as string | undefined],
  ]

  return (
    <div className="space-y-3">
      <Card>
        <CardHeader>
          <CardTitle>{t('Appearance')}</CardTitle>
        </CardHeader>
        <CardContent>
          <div ref={themeRow} data-setting="theme" className={ROW}>
            <IconLabel icon={Palette}>{t('Theme')}</IconLabel>
            <div className={cn(CHOICES, stacked && 'basis-full')} role="group" aria-label={t('Theme')}>
              {themeOptions.map(({ value, label, icon: Icon }) => (
                <Button key={value} variant="outline" size="sm" aria-pressed={theme === value} onClick={() => setTheme(value)} className={choice(theme === value)}>
                  <Icon className="size-3.5" />
                  <span>{label}</span>
                </Button>
              ))}
            </div>
          </div>
          <div ref={colorsRow} data-setting="colors" className={cn('mt-3', ROW)}>
            <IconLabel icon={Paintbrush}>{t('Colors')}</IconLabel>
            <div className={cn(CHOICES, stacked && 'basis-full')} role="group" aria-label={t('Colors')}>
              {colorOptions.map(({ value, label, icon: Icon }) => (
                <Button key={label} variant="outline" size="sm" aria-pressed={colors === value} onClick={() => setDisplayOption('colors', value)} className={choice(colors === value)}>
                  <Icon className="size-3.5" />
                  <span>{label}</span>
                </Button>
              ))}
            </div>
          </div>
          <div data-setting="language" className={cn('mt-3', ROW)}>
            <IconLabel htmlFor="language" icon={Languages}>{t('Language')}</IconLabel>
            {/* Applies at once: the pages are drawn again in the new language, still on Settings. */}
            <NativeSelect id="language" value={chosenLanguage()} onChange={(e) => void changeLanguage(e.target.value as LanguageChoice, queryClient)}>
              <option value="auto">{t('Same as the browser')}</option>
              {LANGUAGES.map(language => <option key={language.code} value={language.code}>{language.name}</option>)}
            </NativeSelect>
          </div>
          <div data-setting="text-size" className={cn('mt-3', ROW)}>
            <IconLabel htmlFor="text-size" icon={ALargeSmall}>{t('Text size')}</IconLabel>
            <NativeSelect
              id="text-size"
              value={textSize}
              onChange={(e) => {
                const size = e.target.value as TextSize
                setTextSize(size)
                setTextSizeState(size)
              }}
            >
              {TEXT_SIZES.map(({ value }) => <option key={value} value={value}>{textSizeLabels[value]}</option>)}
            </NativeSelect>
          </div>
          <IncognitoSwitch />
          <OptionSwitch option="headerSpeeds" icon={Gauge} label={t('Speeds in the header')} />
          <OptionSwitch option="tabSpeeds" icon={AppWindow} label={t('Speeds in the browser tab')} />
          <OptionSwitch option="menuBar" icon={PanelLeft} label={t('Menu bar')} />
          {/* The tab bar is only on phones, and only with the menu bar, so the choice is too. */}
          <OptionSwitch option="tabLabels" icon={Captions} label={t('Tab bar labels')} className={cn('wide:hidden', !menuBar && 'hidden')} />
        </CardContent>
      </Card>

      <BrowserSettings />

      <Card>
        <CardHeader>
          <CardTitle>{t('About')}</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="space-y-1 text-sm">
            {about.filter((row): row is [string, string] => !!row[1]).map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="text-end">{value}</dd>
              </div>
            ))}
          </dl>
          <UpdateCheck />
          <div className="mt-4 space-y-1 border-t pt-4">
            <p className="text-xs text-muted-foreground">{t('qbminimal is open source. Code, pull requests, ideas, discussions, translations and bug reports are all welcome on GitHub.')}</p>
            <a href="https://github.com/kajover/qbminimal/blob/main/CONTRIBUTING.md" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-primary underline underline-offset-2">
              {t('Contribute on GitHub')}
              <ExternalLink className="size-3.5" aria-hidden />
            </a>
          </div>
        </CardContent>
      </Card>

    </div>
  )
}

const EDITS_KEY = 'settings.edits'

// Edits live in SettingsView, so they survive switching sections and are all saved together.
function PreferencesSection({ sectionId, edits, setEdits }: { sectionId: string; edits: Record<string, unknown>; setEdits: (update: (prev: Record<string, unknown>) => Record<string, unknown>) => void }) {
  const { data: original, isLoading } = usePreferences()
  const save = useSavePreferences()
  const section = PREFERENCE_SECTIONS.find(s => s.id === sectionId)

  if (isLoading) return <p className="py-8 text-center text-sm text-muted-foreground">{t('Loading settings...')}</p>
  // A failed refresh keeps the form, with what was typed in it.
  if (!original || !section) return <p className="py-8 text-center text-sm text-muted-foreground">{t('Couldn\'t load qBittorrent\'s settings')}</p>

  const valueFor = (def: PrefDef) => (def.key in edits ? edits[def.key] : toFormValue(def, original[def.key]))
  const getValue = (key: string) => (key in edits ? edits[key] : original[key])
  // One interface's own address isn't another's, and qBittorrent would then listen nowhere. Its own
  // page starts again at All addresses too.
  const addressFor = (iface: unknown) => (iface === original.current_network_interface ? original.current_interface_address : ['0.0.0.0', '::'].includes(String(getValue('current_interface_address'))) ? getValue('current_interface_address') : '')
  const { changes, invalid, edited } = getChangedPreferences(original, edits)
  // Those that can't be saved yet count too.
  const changeCount = edited.length

  const submit = () => {
    if (invalid.length) {
      toast.error(t('Check these settings'), { description: invalid.join(', ') })
      return
    }
    const password = changes.web_ui_password
    if (password !== undefined && (typeof password !== 'string' || password.length < 6)) {
      toast.error(t('The new password needs at least 6 characters'))
      return
    }
    if (!Object.keys(changes).length) return
    // Also when another page is opened meanwhile, which `mutate` would leave out.
    void save.mutateAsync(changes).then(() => {
      // What was changed again while it saved still waits, also when another page shows by now.
      changeRemembered<Record<string, unknown>>(EDITS_KEY, now => Object.fromEntries(Object.entries(now).filter(([key, value]) => value !== edits[key])))
      toast.success(t('Settings saved'))
      // qBittorrent now serves a different Web UI, which only a reload shows.
      if ('alternative_webui_enabled' in changes || 'alternative_webui_path' in changes) setTimeout(() => window.location.reload(), 1000)
    }, () => undefined)
  }

  return (
    <div className="space-y-3 pb-16">
      {section.groups.map(group => ({ ...group, prefs: getSupportedPrefs(group.prefs, original).filter(def => !def.minutesOf && !def.untilOf) })).filter(group => group.prefs.length > 0).map(group => (
        <Card key={group.title}>
          <CardHeader>
            <CardTitle className="text-base">{group.title}</CardTitle>
            {group.warning && <CardDescription className="text-amber-600 dark:text-amber-400">{group.warning}</CardDescription>}
          </CardHeader>
          <CardContent className="space-y-4">
            {group.prefs.map(def => {
              const disabled = switchedOff(def, getValue)
              return (
                <div key={def.key} data-setting={def.key}>
                  <PreferenceField
                    def={def}
                    value={valueFor(def)}
                    getValue={getValue}
                    onEdit={(changes) => setEdits(prev => ({ ...prev, ...changes }))}
                    onChange={(value) => setEdits(prev => ({ ...prev, [def.key]: value, ...(def.key === 'current_network_interface' && { current_interface_address: addressFor(value) }) }))}
                    disabled={disabled}
                    hasUnsavedChanges={changeCount > 0}
                  />
                </div>
              )
            })}
          </CardContent>
        </Card>
      ))}

      {changeCount > 0 && (
        // Kept in view above the tab bar while the page scrolls.
        <div className="glass sticky bottom-[calc(var(--bottom-nav-height,0px)+0.25rem)] z-10 flex flex-wrap items-center justify-between gap-2 rounded-2xl p-3">
          <span className="text-sm">{changeCount === 1 ? t('1 unsaved change') : t('{changeCount} unsaved changes', { changeCount })}</span>
          <div className="ms-auto flex flex-wrap justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setEdits(() => ({}))}><Undo2 />{t('Discard')}</Button>
            <Button size="sm" disabled={save.isPending} onClick={submit}><Check />{save.isPending ? t('Saving...') : t('Save')}</Button>
          </div>
        </div>
      )}
    </div>
  )
}


// The choices in the App section, which aren't among qBittorrent's preferences.
const appSettings = (menuBar: boolean, canShare: boolean): [id: string, label: string, group: string][] => [
  ['theme', t('Theme'), t('Appearance')],
  ['colors', t('Colors'), t('Appearance')],
  ['language', t('Language'), t('Appearance')],
  ['text-size', t('Text size'), t('Appearance')],
  ['option-incognito', t('Incognito mode'), t('Appearance')],
  ['option-headerSpeeds', t('Speeds in the header'), t('Appearance')],
  ['option-tabSpeeds', t('Speeds in the browser tab'), t('Appearance')],
  ['option-menuBar', t('Menu bar'), t('Appearance')],
  ...(menuBar && !matchMedia(WIDE).matches ? [['option-tabLabels', t('Tab bar labels'), t('Appearance')] as [string, string, string]] : []),
  ...(canShare ? [['share', t('Share settings between browsers'), t('This browser')] as [string, string, string]] : []),
  ['notices', t('Finished downloads'), t('This browser')],
  ['magnets', t('Magnet links'), t('This browser')],
  ['shortcuts', t('Keyboard and mouse'), t('This browser')],
]

// Every setting the page can show, those of qBittorrent as far as it has them.
function useAllSettings(): FoundSetting[] {
  const { data: original } = usePreferences()
  const menuBar = useDisplayOption('menuBar')
  const canShare = useApiFeature('clientData')
  return useMemo(() => [
    ...appSettings(menuBar, canShare).map(([id, label, group]) => ({ id, label, group, section: 'app', sectionTitle: t('App') })),
    ...(original ? PREFERENCE_SECTIONS.flatMap(section => section.groups.flatMap(group =>
      getSupportedPrefs(group.prefs, original).filter(def => !def.minutesOf && !def.untilOf).map(def => ({ id: def.key, label: def.until ? `${t('Time')} (${def.label} – ${def.until.label})` : def.label, help: def.help, group: group.title, section: section.id, sectionTitle: section.title })))) : []),
  ], [original, menuBar, canShare])
}

// Brings a setting into view, with the focus on it, and outlines it for a moment.
function showSetting(id: string) {
  const row = document.querySelector<HTMLElement>(`[data-setting="${CSS.escape(id)}"]`)
  if (!row) return
  row.scrollIntoView({ block: 'center' })
  // Not a drop-down on phones, which would open its picker, nor a field, which would open the keyboard.
  if (!matchMedia('(pointer: coarse)').matches) row.querySelector<HTMLElement>('input, select, textarea, button')?.focus({ preventScroll: true })
  row.dataset.found = ''
  setTimeout(() => { delete row.dataset.found }, 2000)
}

// What a search finds, in place of the section: each opens its section at the setting.
function FoundSettings({ found, onOpen }: { found: FoundSetting[]; onOpen: (setting: FoundSetting) => void }) {
  const { data: original, isLoading } = usePreferences()
  // Without qBittorrent's settings, only this app's own were searched.
  const missing = isLoading ? t('Loading settings...') : !original && t('Couldn\'t load qBittorrent\'s settings')
  if (!found.length) return <p role="status" className="py-8 text-center text-sm text-muted-foreground">{missing || t('Nothing found')}</p>
  return (
    <Card>
      <CardContent>
        <ul className="-mx-2 divide-y">
          {found.map(setting => (
            <li key={setting.id}>
              <button type="button" className="w-full rounded-md px-2 py-2 text-start outline-hidden hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring" onClick={() => onOpen(setting)}>
                <span className="block text-sm wrap-break-word">{setting.label}</span>
                <span className="block text-xs text-muted-foreground">{setting.sectionTitle} · {setting.group}</span>
              </button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}

// Closing the page or opening it anew, as shared settings or an update do, loses changes not saved yet,
// so the browser asks first, on every page of the app.
let savedPreferences: Record<string, unknown> | undefined
function askWhileUnsaved(event: BeforeUnloadEvent) {
  const edits = (remembered(EDITS_KEY) ?? {}) as Record<string, unknown>
  const unsaved = Object.keys(edits).length > 0 && getChangedPreferences(savedPreferences ?? {}, edits).edited.length > 0
  // Cookies are saved apart from the other settings.
  if (unsaved || remembered('settings.cookies')) event.preventDefault()
}

export function SettingsView() {
  // Kept while another page shows, so unsaved changes aren't lost by looking something up there.
  const [sectionId, setSectionId] = useRemembered('settings.section', 'app')
  const [edits, setEdits] = useRemembered<Record<string, unknown>>(EDITS_KEY, {})
  const { data: saved } = usePreferences()
  useEffect(() => { savedPreferences = saved as Record<string, unknown> | undefined ?? savedPreferences }, [saved])
  // Stays after this page is left, as the changes do; added again, it's still only there once.
  useEffect(() => window.addEventListener('beforeunload', askWhileUnsaved), [])

  const settings = useAllSettings()
  const [query, setQuery] = useState('')
  const found = findSettings(settings, query)
  // The setting to show once its section is on the page.
  const [target, setTarget] = useState<{ id: string } | null>(null)
  useEffect(() => { if (target) showSetting(target.id) }, [target])
  const open = (setting: FoundSetting) => {
    setQuery('')
    setSectionId(setting.section)
    setTarget({ id: setting.id })
  }

  return (
    // The whole page scrolls, like the torrent cards, rather than a box that stops at the screen's bottom.
    <div className="flex flex-col gap-4">
      <PageHeader title={t('Settings')} />
      {/* Beside the sections where there's room, above them otherwise. */}
      <div className="flex flex-wrap-reverse items-center gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1 basis-88"><SectionNav label={t('Settings sections')} sections={SECTIONS} current={sectionId} onChange={(id) => { setQuery(''); setSectionId(id) }} /></div>
        <SearchInput
          aria-label={t('Search')}
          placeholder={t('Search')}
          title={withKeys(t('Search'), 'S')}
          data-key="s"
          value={query}
          onValueChange={setQuery}
          onKeyDown={(e) => {
            // Those end a word being put together in Chinese, Japanese or Korean.
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Escape') setQuery('')
            if (e.key === 'Enter' && found[0]) open(found[0])
          }}
          className="grow basis-48 sm:max-w-52 max-sm:basis-full"
          inputClassName="h-8"
        />
      </div>
      <div>
        {query.trim() ? <FoundSettings found={found} onOpen={open} /> : sectionId === 'app' ? <AppSection /> : <PreferencesSection sectionId={sectionId} edits={edits} setEdits={setEdits} />}
      </div>
    </div>
  )
}
