import { describe, expect, it } from 'vitest'
import { encodeUrls } from './trackers'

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
})
