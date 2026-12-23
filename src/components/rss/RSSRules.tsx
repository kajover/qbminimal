import { foldCase } from '@/lib/collate'
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Download, Plus, Save, Trash2, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useCategories, useRemoveRSSRule, useRSSFeeds, useRSSRules, useSetRSSRule } from '@/hooks/useApi'
import { toast, reportFailure } from '@/hooks/use-toast'
import type { RSSRule } from '@/types'
import { RuleMenu } from './RuleExtras'
import { SearchInput } from '@/components/SearchInput'
import { SwitchedOffNote } from './SwitchedOffNote'
import { RSS_LIST, RSS_SEARCH, RSS_TOOLS } from './rssActions'
import { exportRules, parseRulesFile } from '@/lib/rssRulesFile'
import { withKeys } from '@/lib/shortcutKeys'
import { changedOnTop, episodeFilter, ruleAdding, withRuleAdding, type Choice3, type ContentLayout, type RuleAdding } from '@/lib/rssRuleOptions'
import { qbitClient } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import { t } from '@/i18n'

const EMPTY_RULE: RSSRule = { enabled: true, mustContain: '', mustNotContain: '', useRegex: false, affectedFeeds: [], assignedCategory: '', savePath: '' }

interface Editing {
  name: string
  isNew: boolean
  rule: RSSRule
  adding: RuleAdding
}

const selectClass = 'border-input dark:bg-input/30 h-9 w-full rounded-md border bg-transparent px-2 text-sm'

const EPISODE_HELP = () => t('A season, then episodes: 1x2;8-15;30-; is season 1, episodes 2, 8 to 15, and 30 on, plus all later seasons.')

// When the rule last added a torrent, as dates show everywhere.
function lastMatchText(lastMatch: string | undefined) {
  const date = lastMatch ? new Date(lastMatch) : null
  return date && !Number.isNaN(date.getTime()) ? formatDateTime(date.getTime() / 1000) : t('Never')
}

export function RSSRules() {
  const { data: rules, isLoading } = useRSSRules()
  const { data: feedsData, isError: feedsFailed } = useRSSFeeds()
  const { data: categories } = useCategories()
  const queryClient = useQueryClient()
  const setRule = useSetRSSRule()
  const removeRule = useRemoveRSSRule()
  const [editing, setEditing] = useState<Editing | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [removing, setRemoving] = useState<string | null>(null)
  const [removeOpen, setRemoveOpen] = useState(false)
  const [search, setSearch] = useState('')
  // Counts what was opened: a slow answer mustn't close the dialog opened since.
  const opening = useRef(0)
  // The rule as the editor opened with it, to tell what was changed here.
  const opened = useRef<Editing | null>(null)
  const [saving, setSaving] = useState(false)

  const feeds = feedsData?.feeds ?? []
  const importInput = useRef<HTMLInputElement>(null)
  const [importing, setImporting] = useState(false)

  const download = () => {
    const url = URL.createObjectURL(new Blob([exportRules(rules ?? {})], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'qbittorrent-rss-rules.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  // Like qBittorrent's own import, a rule with the same name is replaced.
  const importFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const parsed = parseRulesFile(await file.text())
    if (typeof parsed === 'string') {
      toast.error(t('Couldn\'t import rules'), { description: parsed })
      return
    }
    setImporting(true)
    const names = Object.keys(parsed)
    const replaced = names.filter(name => rules?.[name]).length
    let failed = 0
    for (const name of names) {
      try {
        await setRule.mutateAsync({ name, rule: parsed[name] })
      } catch {
        failed++
      }
    }
    setImporting(false)
    const imported = names.length - failed
    if (failed > 0) toast.warning(t('Imported {imported} of {length} rules', { imported, length: names.length }), { description: t('{failed} couldn\'t be saved.', { failed }) })
    else toast.success(imported === 1 ? t('Imported 1 rule') : t('Imported {imported} rules', { imported }), { description: replaced > 0 ? t('{replaced} replaced a rule with the same name.', { replaced }) : undefined })
  }
  const update = (patch: Partial<RSSRule>) => setEditing(current => current && { ...current, rule: { ...current.rule, ...patch } })
  const updateAdding = (patch: Partial<RuleAdding>) => setEditing(current => current && { ...current, adding: { ...current.adding, ...patch } })

  const open = (next: Editing) => {
    opening.current++
    setEditing(next)
    opened.current = next
    setEditorOpen(true)
  }

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!editing) return
    const name = editing.name.trim()
    if (!name) return
    const episodes = episodeFilter(editing.rule.episodeFilter ?? '')
    if (episodes === null) {
      toast.error(t('Episode filter'), { description: EPISODE_HELP() })
      return
    }
    const turn = opening.current
    const before = opened.current
    setSaving(true)
    const def: RSSRule = withRuleAdding({ ...editing.rule, savePath: editing.rule.savePath?.trim(), episodeFilter: episodes }, editing.adding)
    try {
      // The rule may have added torrents since the page read it. What it noted about them stays, or
      // it would add the same episodes again.
      const now = (await qbitClient.getRSSRules())[name]
      // Asked now, as the rule may have been made elsewhere, or the page's list never loaded.
      if (editing.isNew && now) {
        toast.error(t('A rule with this name already exists'))
        return
      }
      // Deleted or renamed elsewhere: saving would bring it back, to download the same things again.
      if (!editing.isNew && !now) {
        toast.error(t('Failed to save rule'))
        void queryClient.invalidateQueries({ queryKey: ['rss', 'rules'] })
        return
      }
      // Only what was changed here goes on top of the rule as it is now: it may have been changed
      // elsewhere since, such as switched off.
      if (now && before) {
        const old: RSSRule = withRuleAdding(before.rule, before.adding)
        const kept = (Object.keys(def) as (keyof RSSRule)[]).filter(key => key in now && JSON.stringify(def[key]) === JSON.stringify(old[key]))
        const params = now.torrentParams && changedOnTop(now.torrentParams, old.torrentParams ?? {}, def.torrentParams ?? {})
        Object.assign(def, Object.fromEntries(kept.map(key => [key, now[key]])))
        // Its category, tags and the like are one setting to qBittorrent, but not to whoever changed them.
        if (params) def.torrentParams = params
      }
      if (now) Object.assign(def, { lastMatch: now.lastMatch, previouslyMatchedEpisodes: now.previouslyMatchedEpisodes })
      await setRule.mutateAsync({ name, rule: def })
      toast.success(t('Rule saved'))
      if (opening.current === turn) setEditorOpen(false)
    } catch (error) {
      reportFailure(t('Failed to save rule'), error)
    } finally {
      setSaving(false)
    }
  }

  const confirmRemove = async () => {
    if (!removing) return
    const opened = opening.current
    try {
      await removeRule.mutateAsync(removing)
      toast(t('Rule removed'))
      if (opening.current === opened) setRemoveOpen(false)
    } catch (error) {
      reportFailure(t('Failed to remove rule'), error)
    }
  }

  const needle = foldCase(search.trim())
  const shownRules = Object.entries(rules ?? {}).filter(([name, rule]) => !needle || foldCase(name).includes(needle) || foldCase(rule.mustContain ?? '').includes(needle))

  return (
    // The page's rules section: a toolbar and the list, as on the Logs page.
    <>
      <div className="flex flex-wrap items-center gap-1">
        <SearchInput className={RSS_SEARCH} aria-label={t('Filter rules')} placeholder={t('Search')} title={withKeys(t('Search'), 'S')} data-key="s" value={search} onValueChange={setSearch} />
        <input ref={importInput} type="file" accept=".json,application/json" className="hidden" onChange={importFile} />
        <div className={RSS_TOOLS}>
        <Button variant="outline" size="icon" className="shrink-0" aria-label={t('Import rules')} title={t('Import rules from a file')} disabled={importing} onClick={() => importInput.current?.click()}>
          <Upload />
        </Button>
        <Button variant="outline" size="icon" className="shrink-0" aria-label={t('Export rules')} title={t('Export rules to a file')} disabled={!rules || Object.keys(rules).length === 0} onClick={download}>
          <Download />
        </Button>
        <Button variant="outline" size="icon" className="shrink-0" aria-label={t('Add rule')} title={withKeys(t('Add rule'), 'N')} data-key="n" onClick={() => open({ name: '', isNew: true, rule: EMPTY_RULE, adding: ruleAdding(EMPTY_RULE) })}>
          <Plus />
        </Button>
        </div>
      </div>

      <SwitchedOffNote of="rules" />
      <div className={RSS_LIST}>
      {!rules ? (
        <p className="py-8 text-center text-sm text-muted-foreground">{isLoading ? t('Loading...') : t('Couldn\'t load RSS')}</p>
      ) : Object.keys(rules).length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">{t('No rules configured. Add one with +')}</p>
      ) : shownRules.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">{t('No matching entries')}</p>
      ) : (
        <ul className="divide-y">
        {shownRules.map(([name, rule]) => (
          <li key={name} className="flex items-center gap-2 px-2 py-2 hover:bg-muted/60">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {rule.enabled ? t('On') : t('Off')}{rule.mustContain ? t(' · Must contain: {mustContain}', { mustContain: rule.mustContain }) : ''}
                </p>
              </div>
              <RuleMenu name={name} rule={rule} existing={Object.keys(rules ?? {})} onDelete={() => { opening.current++; setRemoving(name); setRemoveOpen(true) }} onEdit={() => open({
                name,
                isNew: false,
                adding: ruleAdding(rule),
                rule: {
                  ...EMPTY_RULE,
                  ...rule,
                  assignedCategory: rule.torrentParams?.category ?? rule.assignedCategory ?? '',
                  savePath: rule.torrentParams?.save_path ?? rule.savePath ?? '',
                },
              })} />
          </li>
        ))}
        </ul>
      )}
      </div>

      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent aria-describedby={undefined} className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing?.isNew ? t('Add rule') : t('Edit rule')}</DialogTitle>
          </DialogHeader>
          {editing && (
            <form onSubmit={save} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="rule-name">{t('Name')}</Label>
                <Input id="rule-name" required disabled={!editing.isNew} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="rule-contain">{t('Must contain')}</Label>
                <Input id="rule-contain" value={editing.rule.mustContain} onChange={(e) => update({ mustContain: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="rule-not-contain">{t('Must not contain')}</Label>
                <Input id="rule-not-contain" value={editing.rule.mustNotContain} onChange={(e) => update({ mustNotContain: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="rule-category">{t('Category')}</Label>
                <select id="rule-category" value={editing.rule.assignedCategory} onChange={(e) => update({ assignedCategory: e.target.value })} className={selectClass}>
                  <option value="">{t('No category')}</option>
                  {editing.rule.assignedCategory && !categories?.[editing.rule.assignedCategory] && <option value={editing.rule.assignedCategory}>{editing.rule.assignedCategory}</option>}
                  {Object.keys(categories ?? {}).map(category => <option key={category} value={category}>{category}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="rule-path">{t('Save location')}</Label>
                <Input id="rule-path" value={editing.rule.savePath} onChange={(e) => update({ savePath: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="rule-tags">{t('Tags, separated by commas')}</Label>
                <Input id="rule-tags" value={editing.adding.tags} onChange={(e) => updateAdding({ tags: e.target.value })} />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="rule-start">{t('When added')}</Label>
                  <select id="rule-start" value={editing.adding.addStopped} onChange={(e) => updateAdding({ addStopped: e.target.value as Choice3 })} className={selectClass}>
                    <option value="">{t('qBittorrent\'s default')}</option>
                    <option value="false">{t('Start')}</option>
                    <option value="true">{t('Don\'t start')}</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="rule-layout">{t('Content layout')}</Label>
                  <select id="rule-layout" value={editing.adding.contentLayout} onChange={(e) => updateAdding({ contentLayout: e.target.value as ContentLayout })} className={selectClass}>
                    <option value="">{t('qBittorrent\'s default')}</option>
                    <option value="Original">{t('Original')}</option>
                    <option value="Subfolder">{t('Create subfolder')}</option>
                    <option value="NoSubfolder">{t('Don\'t create subfolder')}</option>
                  </select>
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="rule-episodes">{t('Episode filter')}</Label>
                {/* Inter would draw the x between digits as ×, but an x is what to type. */}
                <Input id="rule-episodes" className="[font-feature-settings:'calt'_0]" placeholder="1x2;8-15;30-;" value={editing.rule.episodeFilter ?? ''} onChange={(e) => update({ episodeFilter: e.target.value })} />
                <p className="text-xs text-muted-foreground [font-feature-settings:'calt'_0]">{EPISODE_HELP()}</p>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox id="rule-smart" checked={!!editing.rule.smartFilter} onCheckedChange={(checked) => update({ smartFilter: !!checked })} />
                <Label htmlFor="rule-smart">{t('Smart episode filter: skip episodes already added')}</Label>
              </div>
              <div className="space-y-1">
                <Label htmlFor="rule-ignore">{t('After a match, ignore new ones for (days, 0 = never)')}</Label>
                <Input id="rule-ignore" type="number" min={0} step={1} value={editing.rule.ignoreDays ?? 0} onChange={(e) => update({ ignoreDays: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} />
                {!editing.isNew && <p className="text-xs text-muted-foreground">{t('Last match: {date}', { date: lastMatchText(editing.rule.lastMatch) })}</p>}
              </div>
              <div className="flex items-center gap-2">
                <Checkbox id="rule-regex" checked={editing.rule.useRegex} onCheckedChange={(checked) => update({ useRegex: !!checked })} />
                <Label htmlFor="rule-regex">{t('Use regular expressions')}</Label>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox id="rule-enabled" checked={editing.rule.enabled} onCheckedChange={(checked) => update({ enabled: !!checked })} />
                <Label htmlFor="rule-enabled">{t('Rule is on')}</Label>
              </div>
              <fieldset className="space-y-1">
                <legend className="text-sm font-medium">{t('Feeds')}</legend>
                {feeds.length === 0 && <p className="text-xs text-muted-foreground">{feedsData ? t('Add a feed first, so this rule has something to match.') : feedsFailed ? t('Couldn\'t load RSS') : t('Loading...')}</p>}
                {feeds.map(feed => (
                  <div key={feed.uid} className="flex items-center gap-2">
                    <Checkbox
                      id={`rule-feed-${feed.uid}`}
                      checked={editing.rule.affectedFeeds.includes(feed.url)}
                      onCheckedChange={(checked) => update({
                        affectedFeeds: checked
                          ? [...editing.rule.affectedFeeds, feed.url]
                          : editing.rule.affectedFeeds.filter(url => url !== feed.url),
                      })}
                    />
                    <Label htmlFor={`rule-feed-${feed.uid}`} className="min-w-0 truncate">{feed.title}</Label>
                  </div>
                ))}
              </fieldset>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditorOpen(false)}>{t('Cancel')}</Button>
                <Button type="submit" disabled={saving}><Save />{t('Save')}</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={removeOpen} onOpenChange={setRemoveOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('Delete this rule?')}</DialogTitle>
            <DialogDescription>{removing}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoveOpen(false)}>{t('Cancel')}</Button>
            <Button variant="destructive" disabled={removeRule.isPending} onClick={confirmRemove}><Trash2 />{t('Delete')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
