import { QueryClient } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { growingLog } from '@/hooks/useApi'
import { qbitClient } from './api'

afterEach(() => { vi.unstubAllGlobals(); qbitClient.onUnauthorized(null) })

describe('web seeds', () => {
  it('escapes percent signs, which qBittorrent decodes before it reads the address', async () => {
    const sent: URLSearchParams[] = []
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => { sent.push(new URLSearchParams(String(init.body))); return new Response('') }))
    await qbitClient.addWebSeeds('h', ['https://a.test/my%20file', 'https://b.test/x'])
    await qbitClient.editWebSeed('h', 'https://a.test/my%20file', 'https://a.test/a%2Fb')
    await qbitClient.removeWebSeeds('h', ['https://a.test/my%20file'])
    expect(sent[0].get('urls')).toBe('https://a.test/my%2520file|https://b.test/x')
    expect(sent[1].get('origUrl')).toBe('https://a.test/my%2520file')
    expect(sent[1].get('newUrl')).toBe('https://a.test/a%252Fb')
    expect(sent[2].get('urls')).toBe('https://a.test/my%2520file')
  })
})

describe('a refusal (403)', () => {
  const refuse = (check: () => Promise<Response>) => {
    const ended = vi.fn()
    qbitClient.onUnauthorized(ended)
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (url.endsWith('app/version') ? check() : new Response('Cannot write to directory', { status: 403 }))))
    return ended
  }
  it('ends the session only when qBittorrent refuses the check too', async () => {
    const ended = refuse(async () => new Response('', { status: 403 }))
    await expect(qbitClient.setLocation(['h'], '/x')).rejects.toThrow('session has ended')
    expect(ended).toHaveBeenCalled()
  })
  it.each([
    ['answers', async () => new Response('v5.3.1')],
    ['can\'t be reached', async () => { throw new TypeError('Failed to fetch') }],
  ] as const)('keeps the session when the check %s', async (_name, check) => {
    const ended = refuse(check)
    await expect(qbitClient.setLocation(['h'], '/x')).rejects.toThrow('Cannot write to directory')
    expect(ended).not.toHaveBeenCalled()
  })
})

describe('growingLog', () => {
  const entry = (id: number, timestamp = 100 + id) => ({ id, timestamp })
  // Answers as qBittorrent does: the entries with a higher id.
  const reader = (server: { log: { id: number; timestamp: number }[] }) => {
    const client = new QueryClient()
    const load = growingLog(client, ['log'], async known => server.log.filter(e => e.id > known))
    return async () => { const next = await load(); client.setQueryData(['log'], next); return next }
  }
  it('adds the new entries and keeps the same list without any', async () => {
    const server = { log: [entry(0), entry(1)] }
    const read = reader(server)
    const first = await read()
    expect(await read()).toBe(first)
    server.log.push(entry(2))
    expect((await read()).map(e => e.id)).toEqual([0, 1, 2])
  })
  it('starts over when qBittorrent has restarted and numbers from 0 again', async () => {
    const server = { log: [entry(0), entry(1), entry(2)] }
    const read = reader(server)
    await read()
    server.log = [entry(0, 900)]
    expect(await read()).toEqual([entry(0, 900)])
    server.log = [0, 1, 2, 3].map(id => entry(id, 2000 + id))
    expect(await read()).toEqual(server.log)
  })
})

describe('signing in', () => {
  const answer = (body: string | null, status: number) => vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status })))
  it('takes only a refused password for one', async () => {
    answer('Fails.', 200)
    expect(await qbitClient.login('u', 'p')).toBe(false)
    answer('Unauthorized', 401)
    expect(await qbitClient.login('u', 'p')).toBe(false)
    answer(null, 204)
    expect(await qbitClient.login('u', 'p')).toBe(true)
  })
  it('says when the address is banned, or a proxy can\'t reach qBittorrent', async () => {
    answer('Your IP address has been banned after too many failed authentication attempts.', 403)
    await expect(qbitClient.login('u', 'p')).rejects.toThrow('banned')
    answer('<html><body>502 Bad Gateway</body></html>', 502)
    await expect(qbitClient.login('u', 'p')).rejects.toThrow('qBittorrent answered with status 502')
  })
})

it('shows no web page as the reason a request failed', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('\n<!DOCTYPE html><html><body>504</body></html>', { status: 504 })))
  await expect(qbitClient.getTags()).rejects.toThrow('qBittorrent answered with status 504')
})

it('sends a cookie for this session without a date, which would make it an expired one', async () => {
  let sent = ''
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => { sent = new URLSearchParams(String(init.body)).get('cookies')!; return new Response('') }))
  const cookie = { name: 'a', domain: 'x.test', path: '/', value: '1' }
  await qbitClient.setCookies([{ ...cookie, expirationDate: -1 }, { ...cookie, expirationDate: 0 }, { ...cookie, expirationDate: 2_000_000_000 }])
  expect(JSON.parse(sent)).toEqual([cookie, cookie, { ...cookie, expirationDate: 2_000_000_000 }])
})

it('asks for all peers after another torrent, as qBittorrent remembers one list only', async () => {
  const asked: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const query = new URL(url, 'http://localhost').searchParams
    asked.push(`${query.get('hash')} ${query.get('rid')}`)
    return new Response(JSON.stringify({ rid: 1, full_update: query.get('rid') === '0', peers: {} }), { headers: { 'Content-Type': 'application/json' } })
  }))
  const gone = { '1.1.1.1:1': { ip: '1.1.1.1' } } as never
  const a = { rid: 1, showFlags: true, peers: gone }
  await qbitClient.getTorrentPeers('a', a)
  await qbitClient.getTorrentPeers('a', a)
  await qbitClient.getTorrentPeers('b')
  expect((await qbitClient.getTorrentPeers('a', a)).peers).toEqual({})
  expect(asked).toEqual(['a 0', 'a 1', 'b 0', 'a 0'])
})

it('takes a proxy\'s web page for a failure, even with status 200', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('<!DOCTYPE html><html>Sign in</html>')))
  await expect(qbitClient.addTorrentUrl('magnet:?xt=1')).rejects.toThrow()
  await expect(qbitClient.login('u', 'p')).rejects.toThrow('status 200')
  await expect(qbitClient.logout()).rejects.toThrow('status 200')
})

it('says when logging out did not reach qBittorrent, but not when the session was gone already', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
  await expect(qbitClient.logout()).rejects.toThrow()
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 502 })))
  await expect(qbitClient.logout()).rejects.toThrow()
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 403 })))
  await expect(qbitClient.logout()).resolves.toBeUndefined()
})

it('takes a search that is gone already for deleted, but no other failure', async () => {
  const answer = (status: number) => vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status })))
  answer(404)
  await expect(qbitClient.deleteSearch(1)).resolves.toBeUndefined()
  answer(500)
  await expect(qbitClient.deleteSearch(1)).rejects.toThrow()
})
