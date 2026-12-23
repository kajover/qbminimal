import { useLayoutEffect, useMemo, useRef } from 'react'
import { changeRemembered, useRemembered } from './useRemembered'
import { rangeBetween } from '@/lib/selection'

// A set of selected keys, with the last clicked one kept as the anchor for Shift ranges. With a
// memory key it's kept while another page shows.
export function useSelection(order: readonly string[], memoryKey?: string) {
  const [selected, setSelected] = useRemembered<ReadonlySet<string>>(memoryKey, () => new Set())
  const anchor = useRef<string | null>(null)
  // The newest order, for ranges, so the actions below can stay the same function for good.
  const latestOrder = useRef(order)
  useLayoutEffect(() => { latestOrder.current = order })

  // Made once: lists and cards that are drawn again only when their props change keep them.
  const actions = useMemo(() => ({
    toggle(key: string) {
      anchor.current = key
      setSelected(current => {
        const next = new Set(current)
        if (!next.delete(key)) next.add(key)
        return next
      })
    },
    only(key: string) {
      anchor.current = key
      setSelected(new Set([key]))
    },
    // Adds everything between the anchor and this key. The anchor stays, as in file managers. With
    // nothing clicked yet, or that one gone since, it starts at `start`: the row the keyboard is on.
    extendTo(key: string, start = key) {
      if (anchor.current === null || !latestOrder.current.includes(anchor.current)) anchor.current = start
      const from = anchor.current
      setSelected(current => new Set([...current, ...rangeBetween(latestOrder.current, from, key)]))
    },
    replace(keys: Iterable<string>) {
      setSelected(new Set(keys))
    },
    remove(keys: readonly string[]) {
      const drop = new Set(keys)
      const without = (current: ReadonlySet<string>): ReadonlySet<string> => new Set([...current].filter(key => !drop.has(key)))
      // Often after an answer, when another page may show.
      if (memoryKey === undefined) setSelected(without)
      else changeRemembered(memoryKey, without)
    },
    clear() {
      anchor.current = null
      setSelected(new Set())
    },
  }), [setSelected, memoryKey])

  return useMemo(() => ({ selected, ...actions }), [selected, actions])
}
