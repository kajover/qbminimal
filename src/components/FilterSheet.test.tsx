// @vitest-environment jsdom
import { act, render, screen, waitFor } from '@testing-library/react'
import { expect, it } from 'vitest'
import { FilterSheet } from './FilterSidebarParts'

it('starts the keyboard in the sheet, and gives it back to what opened it', async () => {
  const page = (open: boolean) => <><button>Row</button><FilterSheet open={open} onOpenChange={() => {}}><button>Clear</button></FilterSheet></>
  const { rerender } = render(page(false))
  act(() => screen.getByRole('button', { name: 'Row' }).focus())
  rerender(page(true))
  await waitFor(() => expect(screen.getByRole('dialog', { name: 'Filters' })).toHaveFocus())
  rerender(page(false))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Row' })).toHaveFocus())
})
