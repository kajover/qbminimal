// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { setLanguage } from '@/i18n'
import { setCatalogForTests } from '@/i18n'
import { formatBytes, formatCount, formatDateTime, formatDuration, formatShortTime, fromKiB, percentOf, shortName, wholePercent } from './format'

it('shows a dash for a time that is unset or impossible', () => {
  for (const seconds of [undefined, 0, -1, 9e15]) expect(formatDateTime(seconds)).toBe('-')
})

it('gives a short time for the last day, then the day, with the year unless it is this one', () => {
  const now = new Date(2026, 11, 22, 12).getTime() / 1000
  expect(formatShortTime(now - 5, now)).toBe('1m')
  expect(formatShortTime(now - 35 * 60, now)).toBe('35m')
  expect(formatShortTime(now - 2.9 * 3600, now)).toBe('2h')
  expect(formatShortTime(now - 86400, now)).toBe('Dec 21')
  expect(formatShortTime(now + 600, now)).toBe('Dec 22')
  expect(formatShortTime(now - 366 * 86400, now)).toBe('Dec 21, 2025')
  for (const seconds of [undefined, 0, -1, 9e15]) expect(formatShortTime(seconds, now)).toBe('-')
  // The usual digits and calendar in every language, as in the exact dates.
  setCatalogForTests({}, 'fa')
  expect(formatShortTime(now - 2.9 * 3600, now)).toMatch(/2/)
  expect(formatShortTime(now - 366 * 86400, now)).toMatch(/2025/)
  setCatalogForTests({}, 'en')
})

it('gives every whole percent as it is, and 100 only when done', () => {
  for (let percent = 0; percent <= 100; percent++) {
    expect(wholePercent(percent / 100)).toBe(percent)
    expect(percentOf(percent / 100)).toBe(percent)
  }
  expect(wholePercent(0.9999)).toBe(99)
})

it('separates thousands as the app\'s language does, with the same digits everywhere', async () => {
  expect(formatCount(1234567)).toBe('1,234,567')
  await setLanguage('de')
  expect(formatCount(1234567)).toBe('1.234.567')
  await setLanguage('fa')
  expect(formatCount(12)).toBe('12')
  await setLanguage('en')
})

describe('formatDuration', () => {
  it('shows at most two units', () => {
    expect(formatDuration(2 * 86400 + 3 * 3600 + 59)).toBe('2d 3h')
    expect(formatDuration(310)).toBe('5m 10s')
  })

  it('keeps a zero middle unit so the pair stays adjacent', () => {
    expect(formatDuration(86400 + 30)).toBe('1d 0h')
  })

  it('handles zero and short times', () => {
    expect(formatDuration(0)).toBe('0s')
    expect(formatDuration(45)).toBe('45s')
  })

  it('shows a dash for unknown, negative, or infinite values', () => {
    expect(formatDuration(undefined)).toBe('-')
    expect(formatDuration(-1)).toBe('-')
    expect(formatDuration(Infinity)).toBe('-')
  })

  it('shows times of 100 days and more, such as a long seeding time', () => {
    expect(formatDuration(8640000)).toBe('100d 0h')
    expect(formatDuration(8929551)).toBe('103d 8h')
  })
})

describe('formatBytes', () => {
  it.each([
    [0, '0 B'],
    [-5, '0 B'],
    [512, '512 B'],
    [1536, '1.5 KB'],
    [2345678, '2.2 MB'],
    [1073741824, '1 GB'],
    [1048524, '1 MB'],
    [1023898, '999.9 KB'],
    [1035571, '1 MB'],
    [1000, '1 KB'],
    [999, '999 B'],
  ])('formats %d', (bytes, text) => expect(formatBytes(bytes)).toBe(text))
})

it('keeps a huge speed limit within what qBittorrent can hold', () => {
  expect(fromKiB(1.5)).toBe(1536)
  expect(fromKiB(4194304)).toBe(2147483647)
})

it('shortens a long name for a notification in its middle', () => {
  expect(shortName('debian-13.1.0-amd64-netinst.iso')).toBe('debian-13.1.0-amd64-netinst.iso')
  expect(shortName('A.Very.Long.Release.Name.2026.S01E01.1080p.WEB-DL.H.264-GROUP.mkv')).toBe('A.Very.Long.Release.Name…264-GROUP.mkv')
  // Whole emoji, not halves.
  expect(shortName('🎬'.repeat(60))).toBe(`${'🎬'.repeat(24)}…${'🎬'.repeat(14)}`)
})
