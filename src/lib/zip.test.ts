import { expect, it } from 'vitest'
import { uniqueFileNames, zipFiles } from './zip'

// A .zip that unzip and Python's zipfile both open without a complaint: "ä.torrent" and "b.torrent",
// saved at 13:05:08 on 24 December 2026.
const GOOD = [
  '504b0304140000080000a468985d8b29907d02000000020000000a000000c3a42e746f7272656e746465504b0304140000080000a468985d2316c58a',
  '050000000500000009000000622e746f7272656e7464313a6165504b01021400140000080000a468985d8b29907d02000000020000000a0000000000',
  '000000000000000000000000c3a42e746f7272656e74504b01021400140000080000a468985d2316c58a050000000500000009000000000000000000',
  '000000002a000000622e746f7272656e74504b050600000000020002006f000000560000000000',
].join('')

it('makes a .zip other programs open', async () => {
  const text = (value: string) => new TextEncoder().encode(value)
  const zip = zipFiles([{ name: 'ä.torrent', bytes: text('de') }, { name: 'b.torrent', bytes: text('d1:ae') }], new Date(2026, 11, 24, 13, 5, 8))
  const bytes = new Uint8Array(await zip.arrayBuffer())
  expect([...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('')).toBe(GOOD)
})

it('gives every file its own name, without characters a system refuses', () => {
  expect(uniqueFileNames(['a', 'A', 'a', 'b/c: d'], '.torrent')).toEqual(['a.torrent', 'A (2).torrent', 'a (3).torrent', 'b_c_ d.torrent'])
})
