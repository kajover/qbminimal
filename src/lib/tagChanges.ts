import { parseTags } from './torrentFilters'
import { qbitClient } from './api'

// Puts the added tags on the torrents and takes the removed ones off, leaving every other tag as it is.
export async function changeTags(hashes: string[], added: string[], removed: string[]) {
  if (added.length) await qbitClient.addTags(hashes, added)
  if (removed.length) await qbitClient.removeTags(hashes, removed)
}

// Names typed in the tags' search, as tags: one naming a tag, in any case, is that tag, and any
// other a new one. Two tags may differ only in case, so the exact one comes first.
export function typedTags(query: string, existing: readonly string[]): string[] {
  return parseTags(query).map(name => existing.find(tag => tag === name) ?? existing.find(tag => tag.toLowerCase() === name.toLowerCase()) ?? name)
}
