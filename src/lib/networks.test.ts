import { expect, it } from 'vitest'
import { areNetworks } from './networks'

it('takes the networks qBittorrent can read', () => {
  for (const list of ['', '192.168.0.0/24', '10.0.0.1', '192.168.0.0/255.255.255.0', '192.168', 'fd00::/8, ::1\n127.0.0.1/32\n']) expect(areNetworks(list), list).toBe(true)
})

it('refuses the ones qBittorrent would drop', () => {
  for (const list of ['localhost', '192.168.1.0/33', '300.1.1.1', '10.0.0.0/8/8', '10.0.0.0/', 'fd00::/129', '10.0.0.1\nhome.lan']) expect(areNetworks(list), list).toBe(false)
})
