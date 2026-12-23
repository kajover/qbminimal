import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const HOUR = 60 * 60 * 1000
const answers = { ok: true }
beforeEach(() => {
  vi.resetModules()
  answers.ok = true
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (!answers.ok) throw new Error('offline')
    return new Response(JSON.stringify(url.includes('releases') ? { tag_name: 'v9.0.0', assets: [] } : [{ name: 'release-9.0.0' }]))
  }))
})
afterEach(() => vi.unstubAllGlobals())

it('asks again within the hour after a check that failed, not only 12 hours later', async () => {
  const { checkForUpdates, checkForUpdatesIfDue, getUpdateState } = await import('./updateNotice')
  answers.ok = false
  await checkForUpdates()
  const { lastChecked } = getUpdateState()
  expect(checkForUpdatesIfDue(lastChecked + HOUR / 2)).toBe(false)
  answers.ok = true
  expect(checkForUpdatesIfDue(lastChecked + HOUR)).toBe(true)
  await checkForUpdates()
  expect(getUpdateState().latest?.qbminimal).toBe('9.0.0')
  expect(checkForUpdatesIfDue(getUpdateState().lastChecked + HOUR)).toBe(false)
  expect(checkForUpdatesIfDue(getUpdateState().lastChecked + 12 * HOUR)).toBe(true)
})

it('asks again when the last check seems to be in the future, as after the clock was wrong', async () => {
  const { checkForUpdates, checkForUpdatesIfDue, getUpdateState } = await import('./updateNotice')
  await checkForUpdates()
  expect(checkForUpdatesIfDue(getUpdateState().lastChecked - 24 * HOUR)).toBe(true)
})
