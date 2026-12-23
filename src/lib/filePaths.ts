import { t } from '@/i18n'
import type { Torrent } from '@/types'

// A path's last part, the file or folder's own name, from "/" or "\\" paths.
export const nameOf = (path: string) => path.replace(/[/\\]+$/, '').split(/[/\\]/).pop() || path

// The folder a torrent's files are in now: while it downloads that can be the one for incomplete
// files. Its content path says which, and where one is inside the other, the inner one.
export function filesFolder({ save_path, download_path, content_path }: { [K in 'save_path' | 'download_path' | 'content_path']?: Torrent[K] }): string {
  const bare = (path: string) => path.replace(/[/\\]+$/, '')
  const content = content_path ?? ''
  const holds = (folder: string) => content.startsWith(bare(folder)) && /^[/\\]?$/.test(content.charAt(bare(folder).length))
  const saved = save_path ?? ''
  if (!download_path || !holds(download_path)) return saved
  return holds(saved) && bare(saved).length > bare(download_path).length ? saved : download_path
}

// Where a file of a torrent is on the server, written as its system does: C:\Files\Show\1.mkv on Windows.
export function pathInFolder(folder: string | undefined, path: string): string {
  if (!folder) return path
  const windows = /^([a-z]:)?\\/i.test(folder)
  return `${folder.replace(/[\\/]+$/, '')}${windows ? '\\' : '/'}${windows ? path.replaceAll('/', '\\') : path}`
}

// Paths in a torrent use "/" between folders, whatever the server's system.
export function getRenamedPath(oldPath: string, newName: string): string {
  const slash = oldPath.lastIndexOf('/')
  return slash === -1 ? newName : `${oldPath.slice(0, slash + 1)}${newName}`
}

// Returns why a new file or folder name can't be used, or null if it can.
export function getNameProblem(name: string): string | null {
  const trimmed = name.trim()
  if (!trimmed) return t('Enter a name')
  if (/[/\\]/.test(trimmed)) return t('Names can\'t contain / or \\')
  if (trimmed === '.' || trimmed === '..') return t('Choose a different name')
  return null
}
