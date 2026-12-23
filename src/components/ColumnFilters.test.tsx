// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { fromDateInput, type ColumnFilter } from '@/lib/columnFilters'
import { AddFilterButton, ColumnFilterButton, SidebarFilterButton } from './ColumnFilters'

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

const range = (from: string) => {
  const onChange = vi.fn()
  render(<ColumnFilterButton target={{ id: 'ratio', label: 'Ratio', kind: 'number' }} onChange={onChange} />)
  fireEvent.click(screen.getByRole('button', { name: 'Filter Ratio' }))
  fireEvent.change(screen.getByLabelText('From'), { target: { value: from } })
  fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
  cleanup()
  return onChange.mock.calls[0]?.[0]
}

it('reads numbers typed with the digits of another keyboard', () => {
  for (const typed of ['1.5', '1,5', '١٫٥', '۱٫۵', '१.५', '１.５']) expect(range(typed), typed).toEqual({ type: 'range', min: 1.5 })
})

it('sets no filter for text that is no number, and stays open', () => {
  expect(range('abc')).toBeUndefined()
})

it('lists a chosen value that no torrent has any more, so it can be let go', () => {
  render(<ColumnFilterButton target={{ id: 'private', label: 'Private', kind: 'set', options: () => [{ value: 'no', count: 3 }] }} filter={{ type: 'set', values: ['yes'] }} onChange={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: /Private/ }))
  expect(screen.getAllByRole('checkbox')).toHaveLength(2)
  expect(screen.getAllByRole('checkbox').filter(box => box.getAttribute('aria-checked') === 'true')).toHaveLength(1)
})

it('leaves a bound as it was when it is only shown rounded', () => {
  const again = (filter: ColumnFilter, change?: string) => {
    const onChange = vi.fn()
    render(<ColumnFilterButton target={{ id: 'seeding_time', label: 'Seeding time', kind: 'duration' }} filter={filter} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button'))
    if (change) fireEvent.change(screen.getByLabelText('To'), { target: { value: change } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    cleanup()
    return onChange.mock.calls[0][0]
  }
  // 100 minutes show as 1.667 hours.
  expect(again({ type: 'range', min: 6000 })).toEqual({ type: 'range', min: 6000 })
  expect(again({ type: 'range', min: 6000 }, '2')).toEqual({ type: 'range', min: 6000, max: 7200 })
})

it('keeps a finger held in the popup from the title below it', async () => {
  const below = vi.fn()
  render(<div onPointerDown={below}><SidebarFilterButton label="Filter Status" active={false}><input aria-label="Inside" /></SidebarFilterButton></div>)
  fireEvent.click(screen.getByRole('button', { name: 'Filter Status' }))
  fireEvent.pointerDown(await screen.findByLabelText('Inside'), { pointerType: 'touch' })
  expect(below).not.toHaveBeenCalled()
})

it('starts from the filter a column has when it is picked in the sidebar', () => {
  const onChange = vi.fn()
  const state = { id: 'state', label: 'State', kind: 'set' as const, options: () => [{ value: 'a', count: 3 }, { value: 'b', count: 1 }] }
  render(<AddFilterButton targets={[state]} filters={{ state: { type: 'set', values: ['a'] } }} onChange={onChange} active />)
  fireEvent.click(screen.getByRole('button', { name: /^Column filter/ }))
  expect(screen.getAllByRole('checkbox').map(box => box.getAttribute('aria-checked'))).toEqual(['true', 'false'])
  fireEvent.click(screen.getAllByRole('checkbox')[1])
  fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
  expect(onChange).toHaveBeenCalledWith('state', { type: 'set', values: ['a', 'b'] })
})
