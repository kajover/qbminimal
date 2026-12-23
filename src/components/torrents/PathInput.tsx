import { useEffect, useId, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Input } from '@/components/ui/input'
import { qbitClient } from '@/lib/api'
import { compareNumbered } from '@/lib/collate'

// The folder a typed path is in, with its slash: "/data/fi" and "/data/" are both in "/data/".
// Only for full paths, as qBittorrent lists no others.
const folderOf = (path: string) => /^([/\\]|[A-Za-z]:[/\\])/.test(path) ? path.slice(0, Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1) : ''

// A field for a folder where qBittorrent runs. It suggests the known paths, then, while typing, the
// folders there. qBittorrent before 5.0 can't list folders, so only the known ones show.
export function PathInput({ id, value, onChange, placeholder, known, disabled }: {
  id: string
  value: string
  onChange: (value: string) => void
  placeholder: string
  known: string[]
  disabled?: boolean
}) {
  const listId = useId()
  const folder = folderOf(value.trim())
  // Waits for typing to pause before asking.
  const [settled, setSettled] = useState(folder)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(folder), 250)
    return () => clearTimeout(timer)
  }, [folder])
  const { data: folders } = useQuery({
    queryKey: ['app', 'folders', settled],
    queryFn: () => qbitClient.getDirectoryContent(settled, 'dirs'),
    enabled: !!settled,
    staleTime: 30_000,
    retry: false,
  })
  const suggestions = [...new Set([...known, ...(settled === folder && folders ? folders.toSorted(compareNumbered) : [])])].filter(path => path && path !== value)
  return (
    <>
      <Input id={id} disabled={disabled} list={listId} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="h-9" />
      <datalist id={listId}>{suggestions.map(path => <option key={path} value={path} />)}</datalist>
    </>
  )
}
