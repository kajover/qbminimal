import { lastPlace, rememberPlace, type AddPlace } from './addPlace'
import { DEFAULT_ADD_OPTIONS, type TorrentMetadata } from './addTorrent'

// What was entered on the Add page stays while other pages are open, until it's added or cleared.
const emptyDraft = () => ({ links: '', files: [] as File[], options: { ...DEFAULT_ADD_OPTIONS, ...lastPlace() }, showOptions: false, metadata: null as TorrentMetadata | null, metadataSource: null as string | null, priorities: [] as number[] })
export const addDraft = { current: emptyDraft() }
// Logging out forgets it, as it does the other pages' state.
export const forgetDraft = () => { addDraft.current = emptyDraft() }

// Torrents added from somewhere else went here, so the Add page starts there too, unless something is
// entered on it already.
export function rememberPlaceForNext(place: AddPlace) {
  const last = lastPlace()
  rememberPlace(place)
  const draft = addDraft.current
  // A folder or category picked there counts as entered too.
  const picked = draft.options.savePath !== last.savePath || draft.options.category !== last.category
  if (!picked && !draft.links.trim() && !draft.files.length) addDraft.current = { ...draft, options: { ...draft.options, savePath: place.savePath, category: place.category } }
}
