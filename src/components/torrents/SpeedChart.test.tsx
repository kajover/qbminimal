// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { expect, it } from 'vitest'
import { recordSpeeds } from '@/lib/speedHistory'
import { SpeedChart } from './SpeedChart'

const line = (times: number[]) => {
  for (const time of times) recordSpeeds({ time, down: 1, up: 0 })
  const { container, unmount } = render(<SpeedChart />)
  const path = container.querySelector('path')?.getAttribute('d')?.match(/[ML][\d.]+/g)
  unmount()
  return path
}

it('draws a line however rarely qBittorrent refreshes', () => {
  expect(line([10_000_000, 10_060_000, 10_120_000])).toEqual(['M0.0', 'L300.0', 'L600.0'])
})

it('starts anew when the clock was set back', () => {
  expect(line([5_000_000, 5_002_000])).toEqual(['M0.0', 'L600.0'])
})

it('places speeds by their time, and leaves a gap where none were recorded', () => {
  expect(line([0, 2_000, 98_000, 100_000])).toEqual(['M0.0', 'L12.0', 'M588.0', 'L600.0'])
})
