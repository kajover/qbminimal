import type { Torrent } from '@/types'
import { hasStatus } from './api'
import { parseTags } from './torrentFilters'
import { categoryLimitForm, incompleteFolder, type CategoryExtras } from './categoryOptions'
import { parseShareLimits } from './shareLimits'
import type { RSSRule, TorrentCategory } from '@/types'

// qBittorrent can't rename a category or a tag, so a new one takes the torrents of the old one,
// which is then deleted. The category keeps its save path and other settings.
export interface LabelClient {
  createCategory: (category: string, savePath: string, extras?: CategoryExtras) => Promise<unknown>
  editCategory: (category: string, savePath: string, extras?: CategoryExtras) => Promise<unknown>
  setCategory: (hashes: string[], category: string) => Promise<unknown>
  removeCategories: (categories: string[]) => Promise<unknown>
  createTags: (tags: string[]) => Promise<unknown>
  addTags: (hashes: string[], tags: string[]) => Promise<unknown>
  removeTags: (hashes: string[], tags: string[]) => Promise<unknown>
  deleteTags: (tags: string[]) => Promise<unknown>
  getRSSRules: () => Promise<Record<string, RSSRule>>
  setRSSRule: (name: string, rule: RSSRule) => Promise<unknown>
}

// RSS rules follow, or their next torrent would bring the old name back, without its settings.
async function changeRules(client: LabelClient, change: (rule: RSSRule) => RSSRule | null) {
  for (const [name, rule] of Object.entries(await client.getRSSRules())) {
    const next = change(rule)
    if (next) await client.setRSSRule(name, next)
  }
}

// Its subcategories move along, with their own settings: deleting the old category deletes them
// too, and their torrents would be left with none.
export async function renameCategory(client: LabelClient, torrents: readonly Torrent[], from: string, to: string, savePath: string, extras?: CategoryExtras, categories: Record<string, TorrentCategory> = {}, onCreated: () => void = () => {}) {
  const renamed = (name: string) => (name === from ? to : name.startsWith(`${from}/`) ? to + name.slice(from.length) : null)
  // One already there is from a rename that stopped halfway.
  const missing = (name: string) => !(name in categories)
  if (missing(to)) await client.createCategory(to, savePath, extras)
  // Its settings may have been changed since. Before 5.2, qBittorrent refuses to save the same ones.
  else await client.editCategory(to, savePath, extras).catch((error: unknown) => { if (!hasStatus(error, 409)) throw error })
  onCreated()
  for (const [name, category] of Object.entries(categories)) {
    if (name === from || !renamed(name) || !missing(renamed(name)!)) continue
    const limits = category.ratio_limit !== undefined ? parseShareLimits(categoryLimitForm(category)) ?? undefined : undefined
    await client.createCategory(renamed(name)!, category.savePath ?? '', { ...incompleteFolder(category), limits })
  }
  const moves = new Map<string, string[]>()
  for (const torrent of torrents) {
    const next = renamed(torrent.category ?? '')
    if (!next) continue
    const hashes = moves.get(next)
    if (hashes) hashes.push(torrent.hash)
    else moves.set(next, [torrent.hash])
  }
  for (const [name, hashes] of moves) await client.setCategory(hashes, name)
  await changeRules(client, (rule) => {
    const next = renamed(rule.torrentParams?.category ?? rule.assignedCategory ?? '')
    return next ? { ...rule, assignedCategory: next, ...(rule.torrentParams && { torrentParams: { ...rule.torrentParams, category: next } }) } : null
  })
  await client.removeCategories([from])
}

export async function renameTag(client: LabelClient, torrents: readonly Torrent[], from: string, to: string) {
  await client.createTags([to])
  const hashes = torrents.filter(torrent => parseTags(torrent.tags).includes(from)).map(torrent => torrent.hash)
  if (hashes.length) {
    await client.addTags(hashes, [to])
    await client.removeTags(hashes, [from])
  }
  await changeRules(client, ({ torrentParams, ...rule }) => (torrentParams?.tags?.includes(from)
    ? { ...rule, torrentParams: { ...torrentParams, tags: [...new Set(torrentParams.tags.map(tag => (tag === from ? to : tag)))] } } as RSSRule : null))
  await client.deleteTags([from])
}
