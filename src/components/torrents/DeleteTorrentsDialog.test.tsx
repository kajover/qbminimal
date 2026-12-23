// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import type { Torrent } from '@/types'
import { DeleteTorrentsDialog } from './DeleteTorrentsDialog'

it('schedules with Enter from the days field, once they make sense', async () => {
  const onSchedule = vi.fn()
  const torrent = { hash: 'h', name: 'debian.iso', state: 'uploading', progress: 1, ratio: 0, seeding_time: 0, share_limit_action: 'Default', ratio_limit: -2, seeding_time_limit: -2, inactive_seeding_time_limit: -2 } as unknown as Torrent
  render(<DeleteTorrentsDialog torrents={[torrent]} open onOpenChange={() => {}} onConfirm={() => {}} onSchedule={onSchedule} onCancelSchedule={() => {}} />)
  await userEvent.click(screen.getByRole('checkbox', { name: 'Delete later' }))
  const days = screen.getByLabelText('After seeding (days)')
  fireEvent.change(days, { target: { value: 'x' } })
  await userEvent.type(days, '{Enter}')
  expect(onSchedule).not.toHaveBeenCalled()
  fireEvent.change(days, { target: { value: '7' } })
  await userEvent.type(days, '{Enter}')
  expect(onSchedule).toHaveBeenCalledTimes(1)
})
