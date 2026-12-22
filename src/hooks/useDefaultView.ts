import { useMediaQuery } from '@/hooks/useMediaQuery'
import type { ShownView } from '@/lib/listSettings'
import { ROOM_FOR_TABLE } from '@/lib/pageScroll'
import { isPhone } from '@/lib/platform'

// How torrents and search results show until a view is picked: cards on phones, also held sideways,
// and the table on tablets and computers, unless the window is too narrow for one.
export function useDefaultView(): ShownView {
  const roomy = useMediaQuery(ROOM_FOR_TABLE)
  return roomy && !isPhone() ? 'table' : 'cards'
}
