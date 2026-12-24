// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HoverLabels } from './HoverLabels'

const rest = (element: Element, ms = 1000) => {
  fireEvent.pointerOver(element, { pointerType: 'mouse' })
  act(() => { vi.advanceTimersByTime(ms) })
}

describe('hover labels', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it("shows a field's hint in place of the browser's own, and gives the title back", () => {
    render(<><HoverLabels /><input title="Finds every word" /></>)
    const field = screen.getByRole('textbox')
    rest(field)
    expect(screen.getByRole('tooltip')).toHaveTextContent('Finds every word')
    expect(field).toHaveAttribute('title', '')
    fireEvent.pointerOut(field, { relatedTarget: document.body })
    expect(screen.queryByRole('tooltip')).toBeNull()
    expect(field).toHaveAttribute('title', 'Finds every word')
  })

  it('leaves out a text that is already on the screen in full', () => {
    render(<><HoverLabels /><span title="debian.iso">debian.iso</span><span title="2026-12-24 12:00">2h</span></>)
    rest(screen.getByText('debian.iso'))
    expect(screen.queryByRole('tooltip')).toBeNull()
    rest(screen.getByText('2h'))
    expect(screen.getByRole('tooltip')).toHaveTextContent('2026-12-24 12:00')
  })

  it("follows a title that changes, without the browser's own coming back", async () => {
    const view = (title: string) => <><HoverLabels /><button type="button" title={title}>x</button></>
    const { rerender } = render(view('Table view'))
    rest(screen.getByRole('button'))
    rerender(view('Card view'))
    await act(() => Promise.resolve())
    expect(screen.getByRole('tooltip')).toHaveTextContent('Card view')
    expect(screen.getByRole('button')).toHaveAttribute('title', '')
  })

  it('keeps the one hint of an explaining button on a click, and shows it on a tap', () => {
    render(<><HoverLabels /><button type="button" title="Hides the names" data-tap-hint>i</button><p>elsewhere</p></>)
    const button = screen.getByRole('button')
    rest(button)
    fireEvent.pointerDown(button, { pointerType: 'mouse' })
    fireEvent.click(button)
    expect(screen.getAllByRole('tooltip')).toHaveLength(1)
    fireEvent.pointerOut(button, { relatedTarget: document.body })
    expect(screen.queryByRole('tooltip')).toBeNull()

    fireEvent.pointerDown(button, { pointerType: 'touch' })
    fireEvent.click(button)
    expect(screen.getByRole('tooltip')).toHaveTextContent('Hides the names')
    fireEvent.pointerDown(screen.getByText('elsewhere'), { pointerType: 'touch' })
    expect(screen.queryByRole('tooltip')).toBeNull()
    expect(button).toHaveAttribute('title', 'Hides the names')
  })

  it('shows the hint of a greyed-out button, which ignores the pointer itself', () => {
    render(<><HoverLabels /><div data-testid="bar"><button type="button" disabled title="Clear results">x</button></div></>)
    const button = screen.getByRole('button')
    button.getBoundingClientRect = () => new DOMRect(10, 10, 20, 20)
    const bar = screen.getByTestId('bar')
    fireEvent.pointerMove(bar, { pointerType: 'mouse', clientX: 15, clientY: 15 })
    act(() => { vi.advanceTimersByTime(1000) })
    expect(screen.getByRole('tooltip')).toHaveTextContent('Clear results')
    fireEvent.pointerMove(bar, { pointerType: 'mouse', clientX: 50, clientY: 15 })
    expect(screen.queryByRole('tooltip')).toBeNull()
    expect(button).toHaveAttribute('title', 'Clear results')
  })

  it('goes away with a title that no longer applies, and stays away', async () => {
    const view = (title?: string) => <><HoverLabels /><button type="button" title={title}>Start</button></>
    const { rerender } = render(view('Only queued torrents can be moved'))
    const button = screen.getByRole('button')
    rest(button)
    rerender(view())
    await act(() => Promise.resolve())
    expect(screen.queryByRole('tooltip')).toBeNull()
    fireEvent.pointerOut(button, { relatedTarget: document.body })
    expect(button).not.toHaveAttribute('title')
  })

  it('shows a name in full when the line around it cuts it off', () => {
    render(<><HoverLabels /><p style={{ textOverflow: 'ellipsis' }}><span title="a-long-name.iso">a-long-name.iso</span></p></>)
    const name = screen.getByText('a-long-name.iso')
    Object.defineProperties(name.parentElement!, { clientWidth: { value: 50 }, scrollWidth: { value: 120 } })
    rest(name)
    expect(screen.getByRole('tooltip')).toHaveTextContent('a-long-name.iso')
  })
})
