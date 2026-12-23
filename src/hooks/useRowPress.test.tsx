// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { expect, it, vi } from 'vitest'
import { useRowPress } from './useRowPress'

const copy = vi.fn()
function List() {
  const [open, setOpen] = useState(false)
  const press = useRowPress<string>({ onPress: () => setOpen(true), onLongPress: () => {}, onMenu: () => {} })
  return <><div {...press('a')}>row</div>{open && <button onClick={copy}>copy</button>}</>
}

it('drops the click a tap leaves behind when it lands on what the tap opened, and only that one', () => {
  render(<List />)
  const touch = { pointerType: 'touch', clientX: 10, clientY: 10 }
  fireEvent.pointerDown(screen.getByText('row'), touch)
  fireEvent.pointerUp(screen.getByText('row'), touch)
  // Safari's late click, now over the button.
  fireEvent.click(screen.getByText('copy'))
  expect(copy).not.toHaveBeenCalled()
  // A tap of its own counts, however soon.
  fireEvent.pointerDown(screen.getByText('row'), touch)
  fireEvent.pointerUp(screen.getByText('row'), touch)
  fireEvent.pointerDown(screen.getByText('copy'), touch)
  fireEvent.pointerUp(screen.getByText('copy'), touch)
  fireEvent.click(screen.getByText('copy'))
  expect(copy).toHaveBeenCalledOnce()
})

it('opens the menu with the menu key after a tap, but not for a held finger', () => {
  const onMenu = vi.fn()
  function Row() {
    return <div {...useRowPress<string>({ onPress: () => {}, onLongPress: () => {}, onMenu })('a')}>one</div>
  }
  render(<Row />)
  const row = screen.getByText('one')
  const touch = { pointerType: 'touch', clientX: 10, clientY: 10 }
  fireEvent.pointerDown(row, touch)
  fireEvent.contextMenu(row)
  fireEvent.pointerUp(row, touch)
  expect(onMenu).not.toHaveBeenCalled()
  fireEvent.keyDown(row, { key: 'ContextMenu' })
  fireEvent.contextMenu(row)
  expect(onMenu).toHaveBeenCalledWith('a')
})
