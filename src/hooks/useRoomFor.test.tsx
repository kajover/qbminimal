// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useRoomFor } from './useRoomFor'

afterEach(() => vi.restoreAllMocks())
function Panel() {
  const [ref, roomy] = useRoomFor(40)
  return <div ref={ref}>{roomy ? 'columns' : 'cards'}</div>
}

it.each([[639, 'cards'], [640, 'columns']])('goes by the width of the panel, not the window (%i px)', (width, shown) => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width)
  vi.spyOn(window, 'getComputedStyle').mockReturnValue({ fontSize: '16px' } as CSSStyleDeclaration)
  render(<Panel />)
  expect(screen.getByText(shown)).toBeInTheDocument()
})
