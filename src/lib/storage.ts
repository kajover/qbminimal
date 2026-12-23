// Small choices remembered on this device. A private window or blocked storage just forgets them.
export function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

// Told of every choice that changes: lib/sharedSettings, and what shows one it may change.
const listeners = new Set<(key: string) => void>()
export function onStored(changed: (key: string) => void) {
  listeners.add(changed)
  return () => { listeners.delete(changed) }
}

export function writeStored(key: string, value: string | null) {
  try {
    if (localStorage.getItem(key) === value) return
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // Not remembered, which only costs the choice next time.
    return
  }
  listeners.forEach(changed => changed(key))
}
