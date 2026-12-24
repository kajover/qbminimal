import { toast as sonner } from 'sonner'
import { t } from '@/i18n'

// Confirmations on the screen that a repeat goes into, and how many each stands for.
const shown = new Map<string, { id: string; count: number }>()
let lastId = 0

// One notification for the same thing done again, instead of another below it. It starts its time
// anew, and moves to the front when something else has come since, or it could count while hidden.
function confirmAgain(key: string, count: number, text: (count: number) => string) {
  const open = sonner.getToasts()
  const last = shown.get(key)
  const before = last && open.some(item => item.id === last.id) ? last : undefined
  const inFront = before && open.at(-1)?.id === before.id
  if (before && !inFront) sonner.dismiss(before.id)
  const now = { id: inFront ? before.id : `${key} ${++lastId}`, count: (before?.count ?? 0) + count }
  shown.set(key, now)
  const gone = () => { if (shown.get(key)?.id === now.id) shown.delete(key) }
  return sonner.success(text(now.count), { id: now.id, onDismiss: gone, onAutoClose: gone })
}

const success: typeof sonner.success = (message, data) =>
  typeof message === 'string' && !data ? confirmAgain(message, 1, () => message) : sonner.success(message, data)

export const toast = Object.assign((...args: Parameters<typeof sonner>) => sonner(...args), sonner, { success })

// Torrents added: those added while the last message still shows are counted together with them.
export function confirmAdded(message: string, count: number) {
  confirmAgain('added', count, total => (total === count ? message : t('{count} added', { count: total })))
}

// A failure, titled, with what went wrong below when the error says.
export function reportFailure(title: string, error: unknown) {
  toast.error(title, { description: error instanceof Error ? error.message : undefined })
}
