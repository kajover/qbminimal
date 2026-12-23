import { useState, type FormEvent } from 'react'
import { Copy, Eraser, Eye, MoreVertical, Pencil, SlidersHorizontal, Trash2 } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { toast, reportFailure } from '@/hooks/use-toast'
import { useWhileShown } from '@/hooks/useWhileShown'
import { qbitClient } from '@/lib/api'
import type { RSSRule } from '@/types'
import { t } from '@/i18n'

function MatchesDialog({ name, onClose }: { name: string; onClose: () => void }) {
  const { data, isLoading, isError } = useQuery({ queryKey: ['rss', 'matches', name], queryFn: () => qbitClient.getRSSMatchingArticles(name) })
  const feeds = Object.entries(data ?? {}).filter(([, titles]) => titles.length > 0)

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent aria-describedby={undefined} className="max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('Matches for {name}', { name })}</DialogTitle>
        </DialogHeader>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">{t('Loading...')}</p>
        ) : isError ? (
          <p className="text-sm text-muted-foreground">{t('Couldn\'t check this rule. Save it first if it\'s new.')}</p>
        ) : feeds.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('Nothing matches yet')}</p>
        ) : (
          feeds.map(([feed, titles]) => (
            <section key={feed} className="space-y-1">
              <h3 className="text-sm font-medium">{feed}</h3>
              <ul className="list-disc space-y-0.5 ps-5 text-xs">
                {titles.map((title, i) => <li key={`${title}-${i}`} className="break-words">{title}</li>)}
              </ul>
            </section>
          ))
        )}
      </DialogContent>
    </Dialog>
  )
}

// Renames a rule, or with `clone` saves a copy of it under a new name. The copy starts with no
// matches of its own.
function NameDialog({ name, existing, clone, onClose }: { name: string; existing: string[]; clone?: RSSRule; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [value, setValue] = useState(clone ? t('{name} (copy)', { name }) : name)
  const [saving, setSaving] = useState(false)
  const whileShown = useWhileShown()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const next = value.trim()
    if (!next || next === name) return onClose()
    if (existing.includes(next)) return toast.error(t('A rule with this name already exists'))
    setSaving(true)
    try {
      // As the rules are now: they may have been changed elsewhere since the page read them. qBittorrent
      // answers a rename to a name that's taken as if it was done, and a copy would replace that rule.
      const now = await qbitClient.getRSSRules()
      if (Object.hasOwn(now, next)) return toast.error(t('A rule with this name already exists'))
      // Deleted elsewhere meanwhile, which qBittorrent doesn't say either.
      if (!clone && !Object.hasOwn(now, name)) {
        void queryClient.invalidateQueries({ queryKey: ['rss', 'rules'] })
        return toast.error(t('Failed to rename rule'))
      }
      if (clone) await qbitClient.setRSSRule(next, { ...(now[name] ?? clone), lastMatch: '', previouslyMatchedEpisodes: [] })
      else await qbitClient.renameRSSRule(name, next)
      await queryClient.invalidateQueries({ queryKey: ['rss', 'rules'] })
      toast.success(clone ? t('Rule copied') : t('Rule renamed'))
      whileShown(onClose)
    } catch (err) {
      reportFailure(clone ? t('Failed to copy rule') : t('Failed to rename rule'), err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{clone ? t('Copy rule') : t('Rename rule')}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <Input aria-label={t('New rule name')} autoFocus value={value} onChange={(e) => setValue(e.target.value)} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>{t('Cancel')}</Button>
            <Button type="submit" disabled={saving}>{clone ? <Copy /> : <Pencil />}{clone ? t('Copy') : t('Rename')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// Forgets the episodes a rule has added, so the smart episode filter takes them again.
function ClearEpisodesDialog({ name, rule, onClose }: { name: string; rule: RSSRule; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [saving, setSaving] = useState(false)
  const whileShown = useWhileShown()
  const clear = async () => {
    setSaving(true)
    try {
      // As the rule is now, or a change made elsewhere would be undone, and a deleted rule come back.
      const now = (await qbitClient.getRSSRules())[name]
      if (!now) {
        void queryClient.invalidateQueries({ queryKey: ['rss', 'rules'] })
        return void toast.error(t('Failed to save rule'))
      }
      await qbitClient.setRSSRule(name, { ...now, previouslyMatchedEpisodes: [] })
      await queryClient.invalidateQueries({ queryKey: ['rss', 'rules'] })
      toast.success(t('Downloaded episodes cleared'))
      whileShown(onClose)
    } catch (err) {
      reportFailure(t('Failed to save rule'), err)
    } finally {
      setSaving(false)
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('Clear downloaded episodes?')}</DialogTitle>
          <DialogDescription>{t('Episodes {name} has added: {count}. Cleared, the rule can add them again.', { name, count: rule.previouslyMatchedEpisodes?.length ?? 0 })}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>{t('Cancel')}</Button>
          <Button type="button" disabled={saving} onClick={clear}><Eraser />{t('Clear')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// One rule's actions behind a menu, as for each feed: its matches, rename, copy, edit and delete.
export function RuleMenu({ name, rule, existing, onEdit, onDelete }: { name: string; rule: RSSRule; existing: string[]; onEdit: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState<'matches' | 'rename' | 'clone' | 'clear' | null>(null)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="size-7 shrink-0" aria-label={t('Actions for {label}', { label: name })} title={t('Actions')}>
            <MoreVertical className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setOpen('matches')}><Eye className="size-4" />{t('Show matching articles')}</DropdownMenuItem>
          <DropdownMenuItem onClick={() => setOpen('rename')}><Pencil className="size-4" />{t('Rename')}</DropdownMenuItem>
          {/* Not the pencil, which renames, as everywhere else. */}
          <DropdownMenuItem onClick={onEdit}><SlidersHorizontal className="size-4" />{t('Edit')}</DropdownMenuItem>
          <DropdownMenuItem onClick={() => setOpen('clone')}><Copy className="size-4" />{t('Copy rule')}</DropdownMenuItem>
          {(rule.previouslyMatchedEpisodes?.length ?? 0) > 0 && <DropdownMenuItem onClick={() => setOpen('clear')}><Eraser className="size-4" />{t('Clear downloaded episodes')}</DropdownMenuItem>}
          <DropdownMenuItem variant="destructive" onClick={onDelete}><Trash2 className="size-4" />{t('Delete')}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {open === 'matches' && <MatchesDialog name={name} onClose={() => setOpen(null)} />}
      {open === 'rename' && <NameDialog name={name} existing={existing} onClose={() => setOpen(null)} />}
      {open === 'clone' && <NameDialog name={name} existing={existing} clone={rule} onClose={() => setOpen(null)} />}
      {open === 'clear' && <ClearEpisodesDialog name={name} rule={rule} onClose={() => setOpen(null)} />}
    </>
  )
}
