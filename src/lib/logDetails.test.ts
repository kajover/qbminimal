import { describe, expect, it } from 'vitest'
import { jsonTokens, parseLogMessage } from './logDetails'

describe('parseLogMessage', () => {
  it('splits the sentence from its quoted details', () => {
    expect(parseLogMessage('Successfully listening on IP. IP: "0.0.0.0". Port: "TCP/51413"')).toEqual({
      summary: 'Successfully listening on IP.',
      fields: [{ key: 'IP', value: '0.0.0.0' }, { key: 'Port', value: 'TCP/51413' }],
    })
  })

  it('reads a message that is only a detail', () => {
    expect(parseLogMessage('Peer ID: "-qB5230-"')).toEqual({ summary: '', fields: [{ key: 'Peer ID', value: '-qB5230-' }] })
    expect(parseLogMessage('UPnP / NAT-PMP support: ON')).toEqual({ summary: '', fields: [{ key: 'UPnP / NAT-PMP support', value: 'ON' }] })
  })

  it('keeps a plain sentence whole', () => {
    expect(parseLogMessage('qBittorrent v5.2.3 started')).toEqual({ summary: 'qBittorrent v5.2.3 started', fields: [] })
    expect(parseLogMessage('Torrent download finished.')).toEqual({ summary: 'Torrent download finished.', fields: [] })
  })

  it('keeps the backslashes of Windows folders, also at the end', () => {
    expect(parseLogMessage('Moved torrent successfully. Torrent: "x". Destination: "C:\\Downloads\\new"').fields[1].value).toBe('C:\\Downloads\\new')
    expect(parseLogMessage('Torrent move canceled. Torrent: "x". Source: "D:\\". Destination: "E:\\"').fields).toEqual([
      { key: 'Torrent', value: 'x' }, { key: 'Source', value: 'D:\\' }, { key: 'Destination', value: 'E:\\' },
    ])
  })

  it('leaves nothing out: details without quotes, after a comma, or with no full stop between them', () => {
    expect(parseLogMessage('File rename failed. Torrent: "x", file: "a.mkv", reason: "No space"')).toEqual({
      summary: 'File rename failed.', fields: [{ key: 'Torrent', value: 'x' }, { key: 'file', value: 'a.mkv' }, { key: 'reason', value: 'No space' }],
    })
    expect(parseLogMessage('Could not remove .torrent file backup. Torrent: "x". File: "a.torrent". Reason: Permission denied').fields[2]).toEqual({ key: 'Reason', value: 'Permission denied' })
    expect(parseLogMessage('Failed to enqueue torrent move. Torrent: "x". Source: "/a" Destination: "/b". Reason: both paths point to the same location').fields.map(field => field.value)).toEqual(['x', '/a', '/b', 'both paths point to the same location'])
    expect(parseLogMessage('Port forwarding succeeded. Protocol: TCP. Local address: "10.0.0.2". External port: 51413. Message: "ok"').fields.map(field => field.value)).toEqual(['TCP', '10.0.0.2', '51413', 'ok'])
  })

  it('reads details named in other languages', () => {
    expect(parseLogMessage('Verschoben. Torrent: "x". Größe: "5"').fields[1]).toEqual({ key: 'Größe', value: '5' })
  })

  it('keeps escaped quotes inside a value', () => {
    expect(parseLogMessage('Failed. Error: "bad \\"name\\""').fields).toEqual([{ key: 'Error', value: 'bad "name"' }])
  })
})

describe('jsonTokens', () => {
  it('marks keys, strings, numbers and literals, and keeps every character', () => {
    const json = JSON.stringify({ id: 3, level: 'info', ok: true, note: null }, null, 2)
    const tokens = jsonTokens(json)
    expect(tokens.map(token => token.text).join('')).toBe(json)
    const kinds = Object.fromEntries(tokens.filter(token => token.kind !== 'plain').map(token => [token.text, token.kind]))
    expect(kinds).toEqual({ '"id"': 'key', '3': 'number', '"level"': 'key', '"info"': 'string', '"ok"': 'key', true: 'literal', '"note"': 'key', null: 'literal' })
  })
})
