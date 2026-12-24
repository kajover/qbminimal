import { foldCase } from '@/lib/collate'
import { copyAndSay } from '@/components/CopyButton'
import { CheckCheck, Clock, Copy, Folder, FolderInput, Link, MoreVertical, Pencil, RefreshCw, Trash2, type LucideIcon } from 'lucide-react'
import { SlidingCountText } from '@/components/SlidingCount'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useApiFeature } from '@/hooks/useApi'
import { getRSSParent } from '@/lib/rss'
import { cn } from '@/lib/utils'
import type { RSSFeed } from '@/types'
import { rssName, type Prompt } from './rssActions'
import { t } from '@/i18n'

const STEP = 12

interface FeedTreeProps {
  feeds: RSSFeed[]
  folders: string[]
  selected: string | null
  // Shows the matching feeds by name or address, without their folders.
  search?: string
  onSelect: (uid: string) => void
  onRefresh: (path: string, label: string) => void
  onMarkRead: (path: string) => void
  onPrompt: (prompt: Prompt) => void
}

// qBittorrent's feed folders as a tree, each feed and folder with its own menu.
export function FeedTree({ feeds, folders, selected, search = '', onSelect, onRefresh, onMarkRead, onPrompt }: FeedTreeProps) {
  // qBittorrent before 5.2 has one refresh time for all feeds, in Settings.
  const canSetInterval = useApiFeature('feedInterval')
  const menu = (label: string, items: [text: string, icon: LucideIcon, run: () => void, danger?: boolean, disabled?: boolean][]) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-7 shrink-0" aria-label={t('Actions for {label}', { label })} title={t('Actions')} onClick={(e) => e.stopPropagation()}>
          <MoreVertical className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
        {items.map(([text, Icon, run, danger, disabled]) => <DropdownMenuItem key={text} disabled={disabled} variant={danger ? 'destructive' : 'default'} onClick={run}><Icon className="size-4" />{text}</DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  )

  const feedRow = (feed: RSSFeed, depth: number) => (
    <li key={feed.uid}>
      <div
        role="button"
        tabIndex={0}
        aria-pressed={selected === feed.uid}
        onClick={() => onSelect(feed.uid)}
        // Not from the menu's button or the menu, whose keys come through here too.
        onKeyDown={(e) => { if (e.target !== e.currentTarget) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(feed.uid) } }}
        className={cn('flex cursor-pointer items-start gap-1 px-2 py-2 outline-hidden hover:bg-muted/60 focus-visible:bg-muted/60', selected === feed.uid && 'bg-muted hover:bg-muted')}
        style={{ marginInlineStart: depth * STEP }}
      >
        <span className="min-w-0 flex-1">
          {/* The new count beside the name, so each feed takes two lines. */}
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm font-medium">{feed.title}</span>
            {feed.unreadCount > 0 && <span className="shrink-0 rounded bg-primary px-1.5 py-0.5 text-xs text-primary-foreground tabular-nums"><SlidingCountText text={t('{count} new', { count: feed.unreadCount })} count={feed.unreadCount} /></span>}
          </span>
          <span className="block truncate text-xs text-muted-foreground">{feed.url}</span>
          {(feed.isLoading || feed.hasError) && (
            <span className="block text-xs">
              {feed.isLoading && <span className="text-muted-foreground">{t('Refreshing...')}</span>}
              {feed.hasError && <span className="text-destructive">{t('Couldn\'t fetch')}</span>}
            </span>
          )}
        </span>
        {menu(feed.title, [
          [t('Refresh'), RefreshCw, () => onRefresh(feed.path, t('Refreshing feed'))],
          [t('Mark all as read'), CheckCheck, () => onMarkRead(feed.path)],
          [t('Rename'), Pencil, () => onPrompt({ kind: 'rename', path: feed.path, isFolder: false })],
          [t('Move to folder'), FolderInput, () => onPrompt({ kind: 'move', path: feed.path })],
          [t('Change address'), Link, () => onPrompt({ kind: 'url', feed })],
          [t('Copy address'), Copy, () => void copyAndSay(feed.url, t('Feed address'))],
          [t('Refresh time'), Clock, () => onPrompt({ kind: 'interval', feed }), false, !canSetInterval],
          [t('Delete'), Trash2, () => onPrompt({ kind: 'remove', path: feed.path, isFolder: false }), true],
        ])}
      </div>
    </li>
  )

  // `parent` is '' for the top level. Folders come before feeds at each level.
  const level = (parent: string, depth: number) => (
    <>
      {folders.filter(path => getRSSParent(path) === parent).map(path => (
        <li key={`folder:${path}`}>
          <div className="flex items-center gap-1 px-2 py-2 text-sm font-medium" style={{ marginInlineStart: depth * STEP }}>
            <Folder className="size-4 text-yellow-500" />
            <span className="min-w-0 flex-1 truncate">{rssName(path)}</span>
            {menu(t('folder {name}', { name: rssName(path) }), [
              [t('Refresh'), RefreshCw, () => onRefresh(path, t('Refreshing folder'))],
              [t('Mark all as read'), CheckCheck, () => onMarkRead(path)],
              [t('Rename'), Pencil, () => onPrompt({ kind: 'rename', path, isFolder: true })],
              [t('Move to folder'), FolderInput, () => onPrompt({ kind: 'move', path })],
              [t('Delete'), Trash2, () => onPrompt({ kind: 'remove', path, isFolder: true }), true],
            ])}
          </div>
          <ul className="list-lines">{level(path, depth + 1)}</ul>
        </li>
      ))}
      {feeds.filter(feed => getRSSParent(feed.path) === parent).map(feed => feedRow(feed, depth))}
    </>
  )

  const note = (text: string) => <p className="py-8 text-center text-sm text-muted-foreground">{text}</p>
  const needle = foldCase(search.trim())
  if (needle) {
    const found = feeds.filter(feed => foldCase(feed.title).includes(needle) || feed.url.toLowerCase().includes(needle))
    return found.length ? <ul className="list-lines">{found.map(feed => feedRow(feed, 0))}</ul> : note(t('No matching entries'))
  }
  return <ul className="list-lines">{level('', 0)}</ul>
}
