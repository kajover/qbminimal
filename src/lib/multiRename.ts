import { compareNumbered } from './collate'
// Renaming many of a torrent's files and folders at once by search and replace, as qBittorrent's
// own "Rename Files" does, with the same options and the same $ variables in the replacement:
// $0-$9 and named groups from a regular expression, and $d, $dd, ... for a running number.

export type RenamePart = 'all' | 'name' | 'extension'

export interface RenameOptions {
  search: string
  replacement: string
  useRegex: boolean
  allOccurrences: boolean
  caseSensitive: boolean
  part: RenamePart
  includeFiles: boolean
  includeFolders: boolean
  // The first number $d stands for.
  numberFrom: number
}

export interface RenameEntry {
  // The whole path in the torrent, and whether it's a folder.
  path: string
  folder: boolean
}

export interface PlannedRename extends RenameEntry {
  name: string
  newName: string
  newPath: string
}

// Every folder and file of a torrent, each folder before what's in it. In the order of qBittorrent's own
// rename page, as $d numbers them in it: folders before files, and "ep2" before "ep10".
export function renameEntries(filePaths: string[]): RenameEntry[] {
  const folders = new Set<string>()
  for (const path of filePaths) {
    const parts = path.split('/')
    for (let i = 1; i < parts.length; i++) folders.add(parts.slice(0, i).join('/'))
  }
  const entries = [...[...folders].map(path => ({ path, folder: true })), ...filePaths.map(path => ({ path, folder: false }))]
  const compare = (a: RenameEntry, b: RenameEntry) => {
    const x = a.path.split('/')
    const y = b.path.split('/')
    for (let i = 0; i < Math.min(x.length, y.length); i++) {
      if (x[i] === y[i]) continue
      const files = [!a.folder && i === x.length - 1, !b.folder && i === y.length - 1]
      if (files[0] !== files[1]) return files[0] ? 1 : -1
      return compareNumbered(x[i], y[i]) || (x[i] < y[i] ? -1 : 1)
    }
    return x.length - y.length
  }
  return entries.sort(compare)
}

// Swaps `token` for `value`, except where a backslash comes before it: then the token stays,
// with its backslash unless `dropEscape`.
function fill(text: string, token: string, value: string, dropEscape = false) {
  let result = ''
  for (let i = 0; i < text.length;) {
    if (text[i] === '\\' && text.startsWith(token, i + 1)) {
      result += dropEscape ? token : `\\${token}`
      i += 1 + token.length
    } else if (text.startsWith(token, i)) {
      result += value
      i += token.length
    } else {
      result += text[i++]
    }
  }
  return result
}

const SPECIAL = /[/\-\\^$*+?.()|[\]{}]/g

// The pattern, null without a search, or a message when the regular expression is invalid.
export function renamePattern({ search, useRegex, allOccurrences, caseSensitive }: RenameOptions): RegExp | string | null {
  if (!search) return null
  const flags = (allOccurrences ? 'g' : '') + (caseSensitive ? '' : 'i')
  try {
    return new RegExp(useRegex ? search : search.replace(SPECIAL, '\\$&'), flags)
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

function matchesIn(pattern: RegExp, text: string): RegExpExecArray[] {
  pattern.lastIndex = 0
  const found: RegExpExecArray[] = []
  for (let last = 0; found.length < 250;) {
    const match = pattern.exec(text)
    if (!match) break
    found.push(match)
    // An empty match doesn't move on, so it would repeat forever.
    if (!pattern.global || pattern.lastIndex === last) break
    last = pattern.lastIndex
  }
  return found
}

// The renames the options make, in the order of `entries`; names that stay the same are left out.
export function planRenames(entries: RenameEntry[], options: RenameOptions): PlannedRename[] {
  const pattern = renamePattern(options)
  if (!(pattern instanceof RegExp)) return []
  const planned: PlannedRename[] = []
  let number = options.numberFrom
  for (const entry of entries) {
    if (entry.folder ? !options.includeFolders : !options.includeFiles) continue
    const slash = entry.path.lastIndexOf('/')
    const name = entry.path.slice(slash + 1)
    const dot = name.lastIndexOf('.')
    const extension = dot > 0 ? name.slice(dot) : ''
    const stem = name.slice(0, name.length - extension.length)
    const [text, offset] = options.part === 'name' ? [stem, 0] : options.part === 'extension' ? [extension, stem.length] : [name, 0]
    const matches = matchesIn(pattern, text)
    if (!matches.length) continue
    let newName = name
    for (const match of [...matches].reverse()) {
      let replacement = options.replacement
      match.forEach((group, index) => { if (group) replacement = fill(replacement, `$${index}`, group) })
      for (const [key, group] of Object.entries(match.groups ?? {})) replacement = fill(replacement, `$${key}`, group ?? '')
      for (let width = 8; width > 0; width--) replacement = fill(replacement, `$${'d'.repeat(width)}`, String(number).padStart(width, '0'))
      replacement = fill(replacement, '$', '', true)
      const start = match.index + offset
      newName = newName.slice(0, start) + replacement + newName.slice(start + match[0].length)
    }
    number++
    if (newName === name) continue
    planned.push({ ...entry, name, newName, newPath: `${entry.path.slice(0, slash + 1)}${newName}` })
  }
  return planned
}

// A slash would move the file into another folder.
export const hasSlash = (entry: PlannedRename) => /[/\\]/.test(entry.newName)

// The planned renames that can't be made: a name has a slash, two names in one folder would be the same, one is
// empty, or files swap names, as each would need the other's name first.
// qBittorrent refuses those, after making the renames before them.
export function renameClashes(entries: RenameEntry[], plan: PlannedRename[]): Set<string> {
  const newPaths = new Map(plan.map(entry => [entry.path, entry.newPath]))
  const counts = new Map<string, number>()
  for (const { path } of entries) {
    const after = newPaths.get(path) ?? path
    counts.set(after, (counts.get(after) ?? 0) + 1)
  }
  // Follows who has the wanted name now, back to the start in a circle. No more steps than names.
  const inCircle = (entry: PlannedRename) => {
    const seen = new Set<string>()
    let path: string | undefined = entry.newPath
    while (path !== undefined && path !== entry.path && !seen.has(path)) {
      seen.add(path)
      path = newPaths.get(path)
    }
    return path === entry.path
  }
  return new Set(plan.filter(entry => !entry.newName.trim() || hasSlash(entry) || inCircle(entry) || counts.get(entry.newPath)! > 1).map(entry => entry.path))
}

// The order to make them in. Deepest first, so a folder is renamed after what's in it, whose paths
// still use its old name. And a name another file still has only once that one has its new name.
export function renameOrder(plan: PlannedRename[]): PlannedRename[] {
  const byPath = new Map(plan.map(entry => [entry.path, entry]))
  const ordered = new Set<PlannedRename>()
  const add = (first: PlannedRename) => {
    const waiting: PlannedRename[] = []
    // A circle of names has no such order (see renameClashes); it stops where it began.
    for (let entry: PlannedRename | undefined = first; entry && !ordered.has(entry) && !waiting.includes(entry); entry = byPath.get(entry.newPath)) waiting.push(entry)
    for (const entry of waiting.reverse()) ordered.add(entry)
  }
  const depth = (entry: PlannedRename) => entry.path.split('/').length
  for (const entry of [...plan].sort((a, b) => depth(b) - depth(a))) add(entry)
  return [...ordered]
}
