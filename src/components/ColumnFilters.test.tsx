// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { fromDateInput } from '@/lib/columnFilters'
import { ColumnFilterButton } from './ColumnFilters'

const pick = (from: string, to: string) => {
  const onChange = vi.fn()
  render(<ColumnFilterButton target={{ id: 'added_on', label: 'Added', kind: 'date' }} onChange={onChange} />)
  fireEvent.click(screen.getByRole('button', { name: 'Filter Added' }))
  fireEvent.change(screen.getByLabelText('From'), { target: { value: from } })
  fireEvent.change(screen.getByLabelText('To'), { target: { value: to } })
  fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
  cleanup()
  return onChange.mock.calls[0][0]
}

it('keeps both days of a date range, whichever way round they were picked', () => {
  const range = { type: 'range', min: fromDateInput('2026-12-05'), max: fromDateInput('2026-12-10', true) }
  expect(pick('2026-12-05', '2026-12-10')).toEqual(range)
  expect(pick('2026-12-10', '2026-12-05')).toEqual(range)
})
