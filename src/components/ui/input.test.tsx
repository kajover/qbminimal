// @vitest-environment jsdom
import { useState } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Input, Textarea } from './input'

function Controlled({ onChange, ...props }: { onChange?: (value: string) => void; type?: string; required?: boolean }) {
  const [value, setValue] = useState('')
  return <Input aria-label="Field" value={value} onChange={(e) => { setValue(e.target.value); onChange?.(e.target.value) }} {...props} />
}

describe('text fields', () => {
  it('show a × once there is text, and it empties the field', async () => {
    const onChange = vi.fn()
    render(<Controlled onChange={onChange} />)
    const field = screen.getByRole('textbox', { name: 'Field' })
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull()

    await userEvent.type(field, 'ubuntu')
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }))

    expect(field).toHaveValue('')
    expect(onChange).toHaveBeenLastCalledWith('')
    expect(field).toHaveFocus()
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull()
  })

  it('empty a field that only has a starting value', async () => {
    render(<Input aria-label="Path" defaultValue="/downloads" />)
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(screen.getByRole('textbox', { name: 'Path' })).toHaveValue('')
  })

  it('leave number and password fields without a ×', () => {
    render(
      <>
        <Input aria-label="Count" type="number" defaultValue="3" />
        <Input aria-label="Password" type="password" defaultValue="secret" />
      </>,
    )
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull()
  })

  it('give no × to a field that is turned off', () => {
    render(<Input aria-label="Locked" defaultValue="x" disabled />)
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull()
  })

  it('give text boxes a × too', async () => {
    render(<Textarea aria-label="Trackers" defaultValue="udp://a" />)
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(screen.getByRole('textbox', { name: 'Trackers' })).toHaveValue('')
  })
})

describe('a field that needs an entry', () => {
  it('shows a small note instead of sending the form, and drops it once typed in', async () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault())
    render(
      <form onSubmit={onSubmit}>
        <Controlled required />
        <button type="submit">Go</button>
      </form>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Go' }))

    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('Fill in this field')
    expect(screen.getByRole('textbox', { name: 'Field' })).toHaveAttribute('aria-invalid', 'true')

    await userEvent.type(screen.getByRole('textbox', { name: 'Field' }), 'a')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('drops a note lying over other things when the field loses focus', () => {
    render(<form style={{ display: 'flex' }}><Controlled required /></form>)
    const field = screen.getByRole('textbox', { name: 'Field' })
    fireEvent.invalid(field)
    expect(screen.getByRole('alert')).toBeInTheDocument()
    fireEvent.blur(field)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('keeps a note with room of its own, so the buttons below stay under the pointer', async () => {
    render(<form><Controlled required /></form>)
    const field = screen.getByRole('textbox', { name: 'Field' })
    fireEvent.invalid(field)
    fireEvent.blur(field)
    expect(screen.getByRole('alert')).toBeInTheDocument()
    await userEvent.type(field, 'a')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('takes spaces alone for an empty field, except in a password', async () => {
    render(<form><Controlled required /><Input aria-label="Password" type="password" required defaultValue="  " /></form>)
    const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Field' })
    await userEvent.type(field, '  ')
    expect(field.validity.valid).toBe(false)
    await userEvent.type(field, 'a')
    expect(field.validity.valid).toBe(true)
    expect(screen.getByLabelText<HTMLInputElement>('Password').validity.valid).toBe(true)
  })
})

describe('a field with a clear button of its own', () => {
  it('leaves out the built-in ×', () => {
    render(<><Input aria-label="A" defaultValue="x" clearable={false} /><Textarea aria-label="B" defaultValue="y" clearable={false} /></>)
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull()
  })
})

it('leaves the note on a bad number to the browser, as the field has no frame for one', () => {
  render(<><Input aria-label="Limit" type="number" min={0} defaultValue="-1" /><Input aria-label="Name" required /></>)
  const note = (name: string) => fireEvent.invalid(screen.getByLabelText(name))
  // false: the browser's own note was called off.
  expect(note('Limit')).toBe(true)
  expect(note('Name')).toBe(false)
  expect(screen.getByRole('alert')).toBeInTheDocument()
})

it('takes the focus to the first of the fields left empty, and says so there only', () => {
  const { container } = render(<form><Input aria-label="Username" required /><Input aria-label="Password" type="password" required /></form>)
  act(() => { container.querySelector('form')!.requestSubmit() })
  expect(screen.getByLabelText('Username')).toHaveFocus()
  expect(screen.getAllByRole('alert')).toHaveLength(1)
  expect(screen.getByLabelText('Username').parentElement).toContainElement(screen.getByRole('alert'))
})
