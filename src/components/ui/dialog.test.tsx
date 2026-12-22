// @vitest-environment jsdom
import { useState } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it } from 'vitest'
import { Dialog, DialogContent, DialogTitle } from './dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './dropdown-menu'

function Page() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)}>Row</button>
      <DropdownMenu>
        <DropdownMenuTrigger>More</DropdownMenuTrigger>
        <DropdownMenuContent><DropdownMenuItem onClick={() => setOpen(true)}>Comment</DropdownMenuItem></DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent aria-describedby={undefined}><DialogTitle>Comment</DialogTitle><input autoFocus aria-label="Text" /></DialogContent>
      </Dialog>
    </>
  )
}

it('gives the focus back to what opened a dialog', async () => {
  render(<Page />)
  const row = screen.getByRole('button', { name: 'Row' })
  act(() => row.focus())
  fireEvent.click(row)
  expect(screen.getByLabelText('Text')).toHaveFocus()
  fireEvent.keyDown(screen.getByLabelText('Text'), { key: 'Escape' })
  await waitFor(() => expect(row).toHaveFocus())
})

it('gives it back to the button of the menu a dialog was picked from', async () => {
  render(<Page />)
  const more = screen.getByRole('button', { name: 'More' })
  act(() => more.focus())
  fireEvent.keyDown(more, { key: 'Enter' })
  const item = await screen.findByRole('menuitem', { name: 'Comment' })
  act(() => item.focus())
  fireEvent.click(item)
  fireEvent.keyDown(await screen.findByLabelText('Text'), { key: 'Escape' })
  await waitFor(() => expect(more).toHaveFocus())
})
