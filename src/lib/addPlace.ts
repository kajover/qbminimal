import { DEFAULT_ADD_OPTIONS, type AddTorrentOptions } from './addTorrent'
import { readStored, writeStored } from './storage'

// The save path and category of the last torrents added, kept on this device, so the next ones
// go to the same place.
const LAST_PLACE_KEY = 'qbminimal.addPlace'
export type AddPlace = Pick<AddTorrentOptions, 'savePath' | 'category'>
export function lastPlace(): AddPlace {
  try {
    const saved: unknown = JSON.parse(readStored(LAST_PLACE_KEY) ?? 'null')
    const place = saved && typeof saved === 'object' ? saved as Record<string, unknown> : {}
    return {
      savePath: typeof place.savePath === 'string' ? place.savePath : DEFAULT_ADD_OPTIONS.savePath,
      category: typeof place.category === 'string' ? place.category : DEFAULT_ADD_OPTIONS.category,
    }
  } catch {
    return { savePath: DEFAULT_ADD_OPTIONS.savePath, category: DEFAULT_ADD_OPTIONS.category }
  }
}
export const rememberPlace = ({ savePath, category }: AddPlace) =>
  writeStored(LAST_PLACE_KEY, savePath || category ? JSON.stringify({ savePath, category }) : null)
