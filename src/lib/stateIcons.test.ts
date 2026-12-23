import { describe, expect, it } from 'vitest'
import { CircleQuestionMark, Clock } from 'lucide-react'
import { CircleFileX, CircleHardDrive } from './circledIcons'
import { getStateIcon, STATUS_ICONS } from './stateIcons'

describe('getStateIcon', () => {
  it('gives each of qBittorrent\'s states the icon of its status', () => {
    const cases: [state: string, completedOn: number, icon: unknown][] = [
      ['downloading', 0, STATUS_ICONS.downloading], ['forcedDL', 0, STATUS_ICONS.downloading], ['metaDL', 0, STATUS_ICONS.downloading], ['forcedMetaDL', 0, STATUS_ICONS.downloading],
      ['uploading', 1, STATUS_ICONS.seeding], ['forcedUP', 1, STATUS_ICONS.seeding],
      ['stalledDL', 0, STATUS_ICONS.stalled], ['stalledUP', 1, STATUS_ICONS.stalled],
      ['stoppedDL', 0, STATUS_ICONS.stopped], ['stoppedDL', 1, STATUS_ICONS.stopped], ['pausedDL', 0, STATUS_ICONS.stopped], ['stoppedUP', 1, STATUS_ICONS.completed], ['pausedUP', 1, STATUS_ICONS.completed],
      ['queuedDL', 0, Clock], ['queuedUP', 1, Clock],
      ['checkingDL', 0, STATUS_ICONS.checking], ['checkingUP', 1, STATUS_ICONS.checking], ['checkingResumeData', 0, STATUS_ICONS.checking],
      ['moving', 0, STATUS_ICONS.moving], ['error', 0, STATUS_ICONS.errored], ['missingFiles', 0, CircleFileX], ['allocating', 0, CircleHardDrive],
      ['somethingNew', 0, CircleQuestionMark],
    ]
    for (const [state, completedOn, icon] of cases) expect(getStateIcon(state, completedOn), state).toBe(icon)
  })

  it('uses the same hourglass for every stalled status', () => {
    expect(STATUS_ICONS.stalledUploading).toBe(STATUS_ICONS.stalled)
    expect(STATUS_ICONS.stalledDownloading).toBe(STATUS_ICONS.stalled)
  })
})

describe('getStatePill', () => {
  it('fills moving, waiting and failed states as qui does, borders the rest, all in their colors', async () => {
    const { getStatePill } = await import('./torrentState')
    for (const state of ['downloading', 'uploading', 'stalledDL', 'stalledUP', 'queuedDL', 'queuedUP', 'pausedDL', 'pausedUP', 'error', 'missingFiles']) expect(getStatePill(state, 0), state).toMatch(/tint-fill/)
    for (const state of ['forcedDL', 'forcedUP', 'metaDL', 'checkingDL', 'checkingResumeData', 'moving', 'allocating', 'stoppedDL', 'stoppedUP']) expect(getStatePill(state, 0), state).toMatch(/tint-border/)
    expect(getStatePill('downloading', 0)).toMatch(/bg-blue-500/)
    expect(getStatePill('uploading', 1)).toMatch(/bg-green-500/)
    expect(getStatePill('error', 0)).toMatch(/bg-red-500/)
    // Stopped before finishing is yellow; completed (stopped after finishing) green.
    expect(getStatePill('stoppedDL', 0)).toMatch(/border-yellow-500/)
    expect(getStatePill('stoppedUP', 1)).toMatch(/border-green-600/)
    // Every pill has qui's shape.
    expect(getStatePill('downloading', 0)).toMatch(/rounded-md border px-2 py-0.5 text-xs font-medium/)
  })
})
