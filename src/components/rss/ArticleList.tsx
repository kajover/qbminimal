import { useEffect, useState, type MouseEvent } from 'react'
import { Download, ExternalLink, Rss } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { formatAgo, formatDateTime } from '@/lib/format'
import { webLink } from '@/lib/webLink'
import type { RSSItem } from '@/types'
import { t } from '@/i18n'

interface ArticleListProps {
  articles: RSSItem[]
  // The feed's names, which the feed picker already shows, so they're left off the titles.
  feedNames?: string[]
  onOpened: (article: RSSItem) => void
  onDownload: (article: RSSItem) => void
}

// A feed's articles, unread ones in bold, as rows like the Logs page's. Opening one marks it read.
export function ArticleList({ articles, feedNames = [], onOpened, onDownload }: ArticleListProps) {
  // Drawn again every minute, so "2 minutes ago" goes on counting.
  const [, tick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => tick(count => count + 1), 60_000)
    return () => clearInterval(timer)
  }, [])
  // Some feeds start every title with their own name, like "Distro releases: item 1".
  const shown = (title: string) => {
    const lower = title.toLowerCase()
    for (const name of feedNames) {
      if (!name || !lower.startsWith(name.toLowerCase())) continue
      const rest = /^\s*[:\-–—|]\s*(.+)$/.exec(title.slice(name.length))
      if (rest) return rest[1]
    }
    return title
  }
  // A middle click opens it in a new tab without a click event, and counts as opened too.
  const opens = (article: RSSItem) => ({
    onClick: () => onOpened(article),
    onAuxClick: (e: MouseEvent) => { if (e.button === 1) onOpened(article) },
  })
  return (
    <ul className="list-lines">
      {articles.map(article => {
        const link = webLink(article.url) ?? webLink(article.link)
        // An article without a title goes by its link.
        const title = article.title || link || '-'
        const date = article.date ? new Date(article.date) : null
        return (
          <li key={article.id} className="flex items-start gap-2 px-2 py-2 hover:bg-muted/60">
            <Rss className={cn('mt-0.5 size-4 shrink-0', article.isRead ? 'text-muted-foreground' : 'text-primary')} aria-label={article.isRead ? t('Read') : t('Unread')} />
            <div className="min-w-0 flex-1 wrap-anywhere">
              {link ? (
                <a href={link} target="_blank" rel="noopener noreferrer" className={cn('text-sm hover:underline', article.isRead ? 'text-muted-foreground' : 'font-semibold')} title={title} {...opens(article)}><bdi>{shown(title)}</bdi></a>
              ) : (
                <p className={cn('text-sm', article.isRead ? 'text-muted-foreground' : 'font-semibold')} title={title}><bdi>{shown(title)}</bdi></p>
              )}
              {date && !Number.isNaN(date.getTime()) && <p className="text-xs text-muted-foreground"><time className="tabular-nums" dateTime={date.toISOString()} title={formatDateTime(date.getTime() / 1000)}>{formatAgo(date.getTime() / 1000)}</time></p>}
              {article.description && <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{article.description}</p>}
            </div>
            {article.torrentUrl && (
              <Button variant="ghost" size="icon" tone="blue" className="size-8" aria-label={t('Download {title}', { title })} title={t('Add the torrent')} onClick={() => onDownload(article)}>
                <Download className="size-4" />
              </Button>
            )}
            {link && (
              <Button variant="ghost" size="icon" className="size-8" asChild>
                <a href={link} target="_blank" rel="noopener noreferrer" aria-label={t('Open {title}', { title })} title={t('Open article')} {...opens(article)}><ExternalLink className="size-4" /></a>
              </Button>
            )}
          </li>
        )
      })}
    </ul>
  )
}
