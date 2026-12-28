import { compareNumbered } from './collate'
import type { RSSFeed, RSSItem } from '@/types'

interface RawArticle {
  id: string
  title: string
  date?: string
  author?: string
  description?: string
  link?: string
  torrentURL?: string
  isRead?: boolean
}

interface RawFeed {
  uid: string
  url: string
  title?: string
  hasError?: boolean
  isLoading?: boolean
  // Seconds. 0 uses qBittorrent's global refresh interval.
  refreshInterval?: number
  lastBuildDate?: string
  articles?: RawArticle[]
}

// rss/items returns a tree: each key is a feed, or a folder holding more of the same.
export type RawRSSTree = { [name: string]: RawFeed | RawRSSTree }

// Every feed and folder, and each feed's articles by the feed's uid.
export interface RSSData {
  feeds: RSSFeed[]
  folders: string[]
  articles: Record<string, RSSItem[]>
}

export interface FlatFeed {
  feed: RSSFeed
  articles: RSSItem[]
}

const isFeed = (node: RawFeed | RawRSSTree): node is RawFeed =>
  typeof (node as RawFeed).uid === 'string' && typeof (node as RawFeed).url === 'string'

// A feed is named after its URL until someone renames it, so the feed's own title reads better then.
const titleOf = (name: string, node: RawFeed | RawRSSTree): string => (isFeed(node) && name === node.url && node.title ? node.title : name)

// A folder's items as their names read: qBittorrent sends capitals before small letters, and 10 before 2.
const inOrder = (tree: RawRSSTree) => Object.entries(tree).sort(([a, one], [b, other]) => compareNumbered(titleOf(a, one), titleOf(b, other)))

// Sort articles by date, newest first, because qBittorrent lists articles in no specific order.
// Articles without a readable date go last.
const timeOf = ({ date }: RawArticle) => Date.parse(date ?? '') || 0
const newestFirst = (articles: RawArticle[]) => articles
  .map(article => ({ article, time: timeOf(article) }))
  .sort((a, b) => b.time - a.time)
  .map(({ article }) => article)

export function flattenRSSTree(tree: RawRSSTree, parent = ''): FlatFeed[] {
  return inOrder(tree).flatMap(([name, node]) => {
    // qBittorrent separates item paths with a backslash.
    const path = parent ? `${parent}\\${name}` : name
    if (!isFeed(node)) return flattenRSSTree(node, path)

    const articles = newestFirst(node.articles ?? [])
    return [{
      feed: {
        uid: node.uid,
        path,
        url: node.url,
        title: titleOf(name, node),
        unreadCount: articles.filter(article => !article.isRead).length,
        hasError: !!node.hasError,
        isLoading: !!node.isLoading,
        refreshInterval: node.refreshInterval,
        lastBuildDate: node.lastBuildDate,
      },
      articles: articles.map(article => ({
        id: article.id,
        feedUID: node.uid,
        title: article.title,
        url: article.link || article.torrentURL || '',
        torrentUrl: article.torrentURL,
        author: article.author,
        date: article.date,
        description: article.description,
        isRead: !!article.isRead,
      })),
    }]
  })
}

// Every folder path in the tree, including empty ones, parents first.
export function listRSSFolders(tree: RawRSSTree, parent = ''): string[] {
  return inOrder(tree).flatMap(([name, node]) => {
    if (isFeed(node)) return []
    const path = parent ? `${parent}\\${name}` : name
    return [path, ...listRSSFolders(node, path)]
  })
}

// The folder part of an item path, or '' for the top level.
export function getRSSParent(path: string): string {
  const cut = path.lastIndexOf('\\')
  return cut === -1 ? '' : path.slice(0, cut)
}

export function joinRSSPath(folder: string, name: string): string {
  return folder ? `${folder}\\${name}` : name
}

export function readRSSTree(tree: RawRSSTree): RSSData {
  const flat = flattenRSSTree(tree)
  return {
    feeds: flat.map(({ feed }) => feed),
    folders: listRSSFolders(tree),
    articles: Object.fromEntries(flat.map(({ feed, articles }) => [feed.uid, articles])),
  }
}

// Only the start of a summary shows, so a very long one isn't read whole.
const SUMMARY_LENGTH = 5000

// A summary's words: feeds send it as HTML. The parsed page is never shown, so nothing in it runs or loads.
export function plainText(html: string): string {
  if (!/[<&]/.test(html)) return html
  // Text from two lines or cells doesn't run together.
  const spaced = html.slice(0, SUMMARY_LENGTH).replace(/<(?=\/?(?:p|br|div|li|tr|td|th|h\d)\b)/gi, ' <')
  const { body } = new DOMParser().parseFromString(spaced, 'text/html')
  body.querySelectorAll('script, style').forEach(element => element.remove())
  return (body.textContent ?? '').replace(/\s+/g, ' ').trim()
}
