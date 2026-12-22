import { describe, expect, it } from 'vitest'
import { getSpeedHistory, HISTORY_LENGTH, niceCeiling, recordSpeeds } from './speedHistory'

describe('speed history', () => {
  it('keeps only the most recent samples', () => {
    for (let i = 0; i < HISTORY_LENGTH + 5; i++) recordSpeeds({ time: i, down: i, up: 0 })
    const history = getSpeedHistory()
    expect(history).toHaveLength(HISTORY_LENGTH)
    expect(history[0].time).toBe(5)
  })

  it('rounds the scale up to 1, 2, or 5 times a power of ten', () => {
    expect(niceCeiling(0)).toBe(1)
    expect(niceCeiling(830)).toBe(1000)
    expect(niceCeiling(1500)).toBe(2000)
    expect(niceCeiling(3_100_000)).toBe(5_000_000)
    expect(niceCeiling(5_000_000)).toBe(5_000_000)
  })
})
