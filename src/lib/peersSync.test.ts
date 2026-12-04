import { describe, expect, it } from 'vitest'
import { applyPeersUpdate } from './peersSync'
import type { TorrentPeer } from '@/types'

const peer = (fields: Partial<TorrentPeer>) => fields as TorrentPeer

describe('applyPeersUpdate', () => {
  it('takes the first answer whole', () => {
    const peers = applyPeersUpdate(undefined, { rid: 1, full_update: true, peers: { a: peer({ ip: '1', progress: 0.5 }) }, show_flags: false })
    expect(peers).toEqual({ peers: { a: { ip: '1', progress: 0.5 } }, showFlags: false, rid: 1 })
  })

  it('merges changed fields, adds new peers and drops the ones that left', () => {
    const first = applyPeersUpdate(undefined, { rid: 1, peers: { a: peer({ ip: '1', progress: 0.5 }), b: peer({ ip: '2' }) }, show_flags: false })
    const next = applyPeersUpdate(first, { rid: 2, peers: { a: { progress: 0.75 }, c: { ip: '3' } }, peers_removed: ['b'] })
    expect(next).toEqual({ peers: { a: { ip: '1', progress: 0.75 }, c: { ip: '3' } }, showFlags: false, rid: 2 })
    expect(first.peers.a.progress).toBe(0.5)
  })

  it('starts over on a full update', () => {
    const first = applyPeersUpdate(undefined, { rid: 1, peers: { a: peer({ ip: '1' }) } })
    expect(applyPeersUpdate(first, { rid: 5, full_update: true, peers: { b: peer({ ip: '2' }) } }).peers).toEqual({ b: { ip: '2' } })
  })
})
