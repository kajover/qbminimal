import { afterEach, expect, it, vi } from 'vitest'
import { storeAppFiles } from './appFiles'

afterEach(() => vi.unstubAllGlobals())

const reply = (type: string, status = 200) => new Response('x', { status, headers: { 'content-type': type } })

it('keeps the files once, never a page sent in their place, and drops other versions', async () => {
  const stores = new Map<string, Map<string, Response>>([['qbminimal-files-0.0.1', new Map()], ['someone-elses', new Map()]])
  vi.stubGlobal('caches', {
    open: async (name: string) => {
      const store = stores.get(name) ?? new Map<string, Response>()
      stores.set(name, store)
      return { match: async (url: string) => store.get(url), put: async (url: string, response: Response) => { store.set(url, response) } }
    },
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
  })
  const fetch = vi.fn(async (url: string) => url.endsWith('login.js') ? reply('text/html') : url.endsWith('gone.js') ? reply('text/javascript', 404) : reply('text/javascript'))
  vi.stubGlobal('fetch', fetch)
  await storeAppFiles(['/assets/a.js', '/assets/login.js', '/assets/gone.js'])
  await storeAppFiles(['/assets/a.js'])
  expect(fetch).toHaveBeenCalledTimes(3)
  const mine = [...stores.keys()].filter(name => name.startsWith('qbminimal-files-'))
  expect(mine).toHaveLength(1)
  expect([...stores.get(mine[0])!.keys()]).toEqual(['/assets/a.js'])
  expect(stores.has('someone-elses')).toBe(true)
})
