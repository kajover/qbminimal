import { useState } from 'react'

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

// A field that shows a value from qBittorrent and follows it, until something is typed: that stays
// until it's saved. Were it kept from the start, saving would undo changes made elsewhere meanwhile.
export function useFollowedField<T>(current: T) {
  const [edit, setEdit] = useState<{ typed: T; from: T } | null>(null)
  return {
    value: edit ? edit.typed : current,
    // What the typing started from.
    from: edit ? edit.from : current,
    set: (typed: T) => setEdit(before => {
      const from = before ? before.from : current
      return same(typed, from) ? null : { typed, from }
    }),
    // Follows again once a value is saved, unless more was typed meanwhile.
    saved: (value: T) => setEdit(before => (before && same(before.typed, value) ? null : before)),
  }
}
