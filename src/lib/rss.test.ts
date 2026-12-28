// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { flattenRSSTree, getRSSParent, joinRSSPath, listRSSFolders, plainText } from './rss'

describe('flattenRSSTree', () => {
  const tree = {
    Movies: { uid: 'a', url: 'https://a.test', title: 'Movie feed', articles: [
      { id: '1', title: 'One', link: 'https://a.test/1', isRead: false },
      { id: '2', title: 'Two', torrentURL: 'magnet:?x', isRead: true },
    ] },
    Folder: { Nested: { uid: 'b', url: 'https://b.test' } },
    'https://c.test/rss': { uid: 'c', url: 'https://c.test/rss', title: 'Feed C' },
  }

  it('flattens folders and keeps each feed path', () => {
    const feeds = flattenRSSTree(tree).map(({ feed }) => [feed.uid, feed.path, feed.title])
    expect(feeds).toEqual([['c', 'https://c.test/rss', 'Feed C'], ['b', 'Folder\\Nested', 'Nested'], ['a', 'Movies', 'Movies']])
  })

  it('lists folders, including empty ones', () => {
    expect(listRSSFolders({ ...tree, Empty: {}, Folder: { Nested: tree.Folder.Nested, Inner: {} } })).toEqual(['Empty', 'Folder', 'Folder\\Inner'])
  })

  it('splits and joins item paths', () => {
    expect(getRSSParent('A\\B\\feed')).toBe('A\\B')
    expect(getRSSParent('feed')).toBe('')
    expect(joinRSSPath('', 'feed')).toBe('feed')
    expect(joinRSSPath('A', 'feed')).toBe('A\\feed')
  })
  it('counts unread articles and maps their links', () => {
    const { feed, articles } = flattenRSSTree(tree).find(({ feed: { uid } }) => uid === 'a')!
    expect(feed.unreadCount).toBe(1)
    expect(articles.map(article => article.url)).toEqual(['https://a.test/1', 'magnet:?x'])
  })
  it('handles an empty tree', () => expect(flattenRSSTree({})).toEqual([]))
})

describe('plainText', () => {
  it('leaves the words of an HTML summary, apart', () => {
    expect(plainText('<p>Size: <b>1 GB</b></p><p>Tom &amp; Ann</p><script>bad()</script><img src="x">')).toBe('Size: 1 GB Tom & Ann')
    expect(plainText('No markup')).toBe('No markup')
  })
})

it('lists feeds and folders as they read, not capitals first and 10 before 2', () => {
  const feed = (url: string, title: string) => ({ uid: url, url, title, articles: [] })
  const tree = { Zebra: feed('https://z.test', ''), 'https://a.test': feed('https://a.test', 'news'), 'Feed 10': {}, 'Feed 2': {}, apple: feed('https://b.test', '') }
  expect(flattenRSSTree(tree).map(({ feed: { title } }) => title)).toEqual(['apple', 'news', 'Zebra'])
  expect(listRSSFolders(tree)).toEqual(['Feed 2', 'Feed 10'])
})

it('lists articles newest first, whatever their time zone, and those without a date last', () => {
  const article = (id: string, date?: string) => ({ id, title: id, date })
  const articles = [article('none'), article('old', '01 Dec 2026 10:00:00 +0000'), article('unreadable', 'soon'), article('newest', '02 Dec 2026 09:00:00 -0500'), article('new', '02 Dec 2026 10:00:00 +0000')]
  const [feed] = flattenRSSTree({ Feed: { uid: 'f', url: 'https://f.test', articles } })
  expect(feed.articles.map(({ id }) => id)).toEqual(['newest', 'new', 'old', 'none', 'unreadable'])
})
