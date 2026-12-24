import { describe, expect, it } from 'vitest'
import { CircleQuestionMark, Clock } from 'lucide-react'
import { CircleHardDrive } from './circledIcons'
import { getStateIcon, STATUS_ICONS } from './stateIcons'

describe('getStateIcon', () => {
  it('gives each of qBittorrent\'s states the icon of its status', () => {
    const cases: [state: string, icon: unknown][] = [
      ['downloading', STATUS_ICONS.downloading], ['forcedDL', STATUS_ICONS.downloading], ['metaDL', STATUS_ICONS.downloading], ['forcedMetaDL', STATUS_ICONS.downloading],
      ['uploading', STATUS_ICONS.seeding], ['forcedUP', STATUS_ICONS.seeding],
      ['stalledDL', STATUS_ICONS.stalledDownloading], ['stalledUP', STATUS_ICONS.stalledUploading],
      ['stoppedDL', STATUS_ICONS.stopped], ['pausedDL', STATUS_ICONS.stopped], ['stoppedUP', STATUS_ICONS.completed], ['pausedUP', STATUS_ICONS.completed],
      ['queuedDL', Clock], ['queuedUP', Clock],
      ['checkingDL', STATUS_ICONS.checking], ['checkingUP', STATUS_ICONS.checking], ['checkingResumeData', STATUS_ICONS.checking],
      ['moving', STATUS_ICONS.moving], ['error', STATUS_ICONS.errored], ['missingFiles', STATUS_ICONS.errored], ['unknown', STATUS_ICONS.errored], ['allocating', CircleHardDrive],
      ['somethingNew', CircleQuestionMark],
    ]
    for (const [state, icon] of cases) expect(getStateIcon(state), state).toBe(icon)
  })

  it('has an icon of its own for each status', () => {
    const icons = Object.values(STATUS_ICONS)
    expect(new Set(icons).size).toBe(icons.length)
  })
})

describe('getStatePill', () => {
  it('fills moving, waiting and failed states as qui does, borders the rest, all in their colors', async () => {
    const { getStatePill } = await import('./torrentState')
    for (const state of ['downloading', 'uploading', 'stalledDL', 'stalledUP', 'queuedDL', 'queuedUP', 'pausedDL', 'pausedUP', 'error', 'missingFiles']) expect(getStatePill(state), state).toMatch(/tint-fill/)
    for (const state of ['forcedDL', 'forcedUP', 'metaDL', 'checkingDL', 'checkingResumeData', 'moving', 'allocating', 'stoppedDL', 'stoppedUP']) expect(getStatePill(state), state).toMatch(/tint-border/)
    expect(getStatePill('downloading')).toMatch(/bg-blue-500/)
    expect(getStatePill('uploading')).toMatch(/bg-green-500/)
    expect(getStatePill('error')).toMatch(/bg-red-500/)
    // Stopped before finishing is yellow; completed (stopped after finishing) green.
    expect(getStatePill('stoppedDL')).toMatch(/border-yellow-500/)
    expect(getStatePill('stoppedUP')).toMatch(/border-green-600/)
    // Every pill has qui's shape.
    expect(getStatePill('downloading')).toMatch(/rounded-md border px-2 py-0.5 text-xs font-medium/)
  })
})
