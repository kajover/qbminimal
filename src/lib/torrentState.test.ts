import { describe, expect, it } from 'vitest'
import { formatEta, getStateLabel, isReannounceable, isStoppedState } from './torrentState'

describe('torrent state helpers', () => {
  it('shortens an ETA to its largest unit', () => {
    expect(formatEta(0)).toBe('0s')
    expect(formatEta(59)).toBe('59s')
    expect(formatEta(3599)).toBe('59m')
    expect(formatEta(7200)).toBe('2h')
    expect(formatEta(3 * 86400 + 5)).toBe('3d')
    expect(formatEta(8640000)).toBe('∞')
    expect(formatEta(-1)).toBe('∞')
  })

  it('treats paused and stopped alike, and calls a stopped finished torrent completed', () => {
    expect(isStoppedState('pausedUP')).toBe(true)
    expect(isStoppedState('stoppedDL')).toBe(true)
    expect(isStoppedState('uploading')).toBe(false)
    expect(getStateLabel('stoppedUP')).toBe('Completed')
    expect(getStateLabel('stoppedDL')).toBe('Stopped')
  })
})

it('says Completed only for a stopped torrent with nothing missing', () => {
  expect(getStateLabel('stoppedUP')).toBe('Completed')
  expect(getStateLabel('pausedUP')).toBe('Completed')
  expect(getStateLabel('stoppedDL')).toBe('Stopped')
})

it('asks trackers only for torrents that contact them', () => {
  for (const state of ['downloading', 'stalledUP', 'forcedDL', 'metaDL']) expect(isReannounceable(state), state).toBe(true)
  for (const state of ['stoppedDL', 'pausedUP', 'queuedDL', 'queuedUP', 'checkingUP', 'checkingResumeData']) expect(isReannounceable(state), state).toBe(false)
})

it("names states with qBittorrent's words", () => {
  const words = { stalledDL: 'Stalled', stalledUP: 'Seeding', forcedUP: '(F) Seeding', metaDL: 'Downloading metadata', checkingResumeData: 'Checking resume data', error: 'Errored', missingFiles: 'Missing Files', unknown: 'Unknown' }
  for (const [state, word] of Object.entries(words)) expect(getStateLabel(state), state).toBe(word)
})
