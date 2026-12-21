import { readStored, writeStored } from './storage'

// The save paths typed for the last torrents added, newest first, kept on this device.
const KEY = 'qbminimal.recentPaths'
const MAX_PATHS = 8

export function recentPaths(): string[] {
  try {
    const saved: unknown = JSON.parse(readStored(KEY) ?? '[]')
    return Array.isArray(saved) ? saved.filter((path): path is string => typeof path === 'string') : []
  } catch {
    return []
  }
}

export function rememberPath(path: string) {
  const trimmed = path.trim()
  if (trimmed) writeStored(KEY, JSON.stringify([trimmed, ...recentPaths().filter(other => other !== trimmed)].slice(0, MAX_PATHS)))
}
