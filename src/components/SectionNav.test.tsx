// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { expect, it } from 'vitest'
import { SectionNav } from './SectionNav'

const SECTIONS = [{ id: 'a', title: 'Articles' }, { id: 'b', title: 'Feeds' }] as const

function Page() {
  const [current, setCurrent] = useState<'a' | 'b'>('a')
  return <SectionNav label="Sections" sections={SECTIONS} current={current} onChange={setCurrent} />
}

// Each name is on the page in both weights, one of them unseen.
it('reads each name out once and marks the open section', () => {
  render(<Page />)
  fireEvent.click(screen.getByRole('button', { name: 'Feeds' }))
  expect(screen.getByRole('button', { name: 'Feeds' })).toHaveAttribute('aria-current', 'page')
  expect(screen.getByRole('button', { name: 'Articles' })).not.toHaveAttribute('aria-current')
})
