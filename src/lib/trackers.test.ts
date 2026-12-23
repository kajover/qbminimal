import { describe, expect, it } from 'vitest'
import { encodeUrls, listedSeed } from './trackers'

describe('encodeUrls', () => {
  it('leaves ordinary URLs unchanged', () => {
    expect(encodeUrls(['udp://a.test:80/announce'])).toBe('udp://a.test:80/announce')
  })

  it('joins several URLs', () => {
    expect(encodeUrls(['udp://a.test', 'https://b.test/x'])).toBe('udp://a.test|https://b.test/x')
  })

  it('escapes characters qBittorrent would otherwise change or split on', () => {
    expect(encodeUrls(['https://a.test/k%20y|z'])).toBe('https://a.test/k%2520y%7Cz')
  })

  // qBittorrent 5.2.3 kept http://a.test/ü/ as http://a.test/\uFFFD/.
  it('escapes letters qBittorrent would read as Latin-1', () => {
    expect(encodeUrls(['http://a.test/ü/日本'])).toBe('http://a.test/%C3%BC/%E6%97%A5%E6%9C%AC')
  })

  it('names a web seed with a space the way qBittorrent finds it', () => {
    expect(encodeUrls([listedSeed('http://a.test/my files/')])).toBe('http://a.test/my%2520files/')
  })
})
