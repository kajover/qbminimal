import { describe, expect, it } from 'vitest'
import { currentLimitGroups, isPastSchedule, parseScheduleFields, scheduleLimits, scheduleOf, sharedSchedule } from './scheduledDelete'

const limits = { ratio_limit: -2, seeding_time_limit: -2, inactive_seeding_time_limit: -2, share_limit_action: 'Default', share_limits_mode: 'Default' }

describe('scheduled delete', () => {
  it('reads days with decimals as whole minutes, and needs one term', () => {
    expect(parseScheduleFields({ days: '0.5', ratio: '' }, false)).toEqual({ seedingMinutes: 720, ratio: null, withFiles: false })
    expect(parseScheduleFields({ days: '7,5', ratio: '1' }, false)).toEqual({ seedingMinutes: 10800, ratio: 1, withFiles: false })
    // More minutes than qBittorrent can hold count as 0 there, so it would delete at once.
    expect(parseScheduleFields({ days: '9999999', ratio: '' }, true)).toBeNull()
    expect(parseScheduleFields({ days: '', ratio: '1.5' }, true)).toEqual({ seedingMinutes: null, ratio: 1.5, withFiles: true })
    expect(parseScheduleFields({ days: '', ratio: '' }, false)).toBeNull()
    expect(parseScheduleFields({ days: '-1', ratio: '1' }, false)).toBeNull()
  })

  it('becomes seeding limits that remove at any one of them', () => {
    expect(scheduleLimits({ seedingMinutes: 10080, ratio: 1, withFiles: true }, limits))
      .toEqual({ ratioLimit: 1, seedingTimeLimit: 10080, inactiveSeedingTimeLimit: -1, shareLimitAction: 'RemoveWithContent', shareLimitsMode: 'MatchAny' })
  })

  it('reads a schedule back only from a torrent\'s own Remove limits', () => {
    expect(scheduleOf(limits)).toBeNull()
    expect(scheduleOf({ ...limits, share_limit_action: 'Remove' })).toBeNull()
    expect(scheduleOf({ ...limits, share_limit_action: 'Remove', ratio_limit: 2, seeding_time_limit: -1 })).toEqual({ seedingMinutes: null, ratio: 2, withFiles: false })
    const a = { ...limits, share_limit_action: 'Remove', ratio_limit: 2 }
    expect(sharedSchedule([a, a])).not.toBeNull()
    expect(sharedSchedule([a, { ...a, ratio_limit: 3 }])).toBeNull()
  })

  it('tells finished torrents already past the terms', () => {
    const schedule = { seedingMinutes: 60, ratio: 1, withFiles: false }
    expect(isPastSchedule({ ratio: 1.2, seeding_time: 0, progress: 1 }, schedule)).toBe(true)
    expect(isPastSchedule({ ratio: 0, seeding_time: 3600, progress: 1 }, schedule)).toBe(true)
    expect(isPastSchedule({ ratio: 5, seeding_time: 0, progress: 0.5 }, schedule)).toBe(false)
    // -1: nothing downloaded, so past any ratio, and deleted right away.
    expect(isPastSchedule({ ratio: -1, seeding_time: 0, progress: 1 }, schedule)).toBe(true)
  })

  it('groups the limits to put back for Undo', () => {
    const groups = currentLimitGroups([{ ...limits, hash: 'a' }, { ...limits, hash: 'b' }, { ...limits, hash: 'c', ratio_limit: 2, seeding_time_limit: -1, inactive_seeding_time_limit: -1 }])
    expect(groups.map(group => group.hashes)).toEqual([['a', 'b'], ['c']])
    expect(groups[0].limits.ratioLimit).toBe(-2)
    // A global part stays global, not "no limit".
    const mixed = currentLimitGroups([{ ...limits, hash: 'd', ratio_limit: 2 }])[0].limits
    expect(mixed).toMatchObject({ ratioLimit: 2, seedingTimeLimit: -2, inactiveSeedingTimeLimit: -2 })
  })
})
