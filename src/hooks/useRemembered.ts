import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'

// What a page had open or picked (the selection, the open details, the filters), kept while the
// app runs, so switching to another page and back finds it as it was left. Only in memory: a
// reload starts fresh, and logging out forgets it. Without a key it's plain state.
const memory = new Map<string, unknown>()
// The pages showing a value now.
const setters = new Map<string, Dispatch<SetStateAction<unknown>>[]>()

export function useRemembered<T>(key: string | undefined, initial: T | (() => T)): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => (key !== undefined && memory.has(key) ? memory.get(key) as T : initial instanceof Function ? initial() : initial))
  useEffect(() => { if (key !== undefined) memory.set(key, value) }, [key, value])
  useEffect(() => {
    if (key === undefined) return
    const setter = setValue as Dispatch<SetStateAction<unknown>>
    setters.set(key, [...(setters.get(key) ?? []), setter])
    return () => { setters.set(key, setters.get(key)!.filter(other => other !== setter)) }
  }, [key])
  return [value, setValue]
}

// Changes a value after an answer, by when its page may have been left, or opened anew.
export function changeRemembered<T>(key: string, change: (value: T) => T) {
  if (memory.has(key)) memory.set(key, change(memory.get(key) as T))
  setters.get(key)?.forEach(set => set(change as (value: unknown) => unknown))
}

export const remembered = (key: string) => memory.get(key)
export const isRemembered = (key: string) => memory.has(key)
export const forget = (...keys: string[]) => keys.forEach(key => memory.delete(key))
export const forgetPages = (except: readonly string[] = []) => [...memory.keys()].forEach(key => { if (!except.includes(key)) memory.delete(key) })
