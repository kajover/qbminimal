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
    expect(getStateLabel('stoppedUP', 1700000000)).toBe('Completed')
    expect(getStateLabel('stoppedDL', 0)).toBe('Stopped')
  })
})

it('says Completed only for a stopped torrent with nothing missing', () => {
  expect(getStateLabel('stoppedUP', 1)).toBe('Completed')
  expect(getStateLabel('pausedUP', 1)).toBe('Completed')
  // Finished once, then more of its files were picked.
  expect(getStateLabel('stoppedDL', 1)).toBe('Stopped')
})

it('asks trackers only for torrents that contact them', () => {
  for (const state of ['downloading', 'stalledUP', 'forcedDL', 'metaDL']) expect(isReannounceable(state), state).toBe(true)
  for (const state of ['stoppedDL', 'pausedUP', 'queuedDL', 'queuedUP', 'checkingUP', 'checkingResumeData']) expect(isReannounceable(state), state).toBe(false)
})
